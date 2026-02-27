const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("EavesdropTipping", function () {
    let tipping;
    let owner;
    let organizer;
    let tipper1;
    let tipper2;
    let platformWallet;
    let relayer;

    const ROOM_ID_STRING = "test-room-123";
    let ROOM_ID; // The derived bytes32 ID

    // Default overhead 60000 gas
    // We'll set gasPrice to 30 gwei for predictable tests
    const TEST_GAS_PRICE = ethers.parseUnits("30", "gwei");

    beforeEach(async function () {
        [owner, organizer, tipper1, tipper2, platformWallet, relayer] = await ethers.getSigners();

        // Deploy proxy with relayer
        const EavesdropTipping = await ethers.getContractFactory("EavesdropTipping");
        tipping = await upgrades.deployProxy(
            EavesdropTipping,
            [platformWallet.address],
            { initializer: "initialize", kind: "uups" }
        );
        await tipping.waitForDeployment();

        // Calculate expected room ID using contract helper
        ROOM_ID = await tipping.getRoomId(ROOM_ID_STRING, organizer.address);
    });

    describe("Deployment", function () {
        it("Should set the correct platform fee recipient", async function () {
            expect(await tipping.platformFeeRecipient()).to.equal(platformWallet.address);
        });

        it("Should set the correct owner", async function () {
            expect(await tipping.owner()).to.equal(owner.address);
        });

        it("Should have correct constants", async function () {
            expect(await tipping.PLATFORM_FEE_BPS()).to.equal(1000);
            expect(await tipping.MAX_BPS()).to.equal(10000);
            expect(await tipping.MIN_TIP_AMOUNT()).to.equal(ethers.parseEther("0.001"));
        });

        it("Should return correct version", async function () {
            expect(await tipping.version()).to.equal("2.0.0");
        });
    });

    describe("Lazy Room Initialization", function () {
        it("Should NOT create room until first tip", async function () {
            const roomInfo = await tipping.getRoomInfo(ROOM_ID);
            expect(roomInfo.exists).to.be.false;
        });

        it("Should create room on first tip", async function () {
            const tipAmount = ethers.parseEther("1");

            await expect(
                tipping.connect(tipper1).tip(ROOM_ID_STRING, organizer.address, { value: tipAmount })
            ).to.emit(tipping, "RoomInitialized")
                .withArgs(ROOM_ID, organizer.address);

            const roomInfo = await tipping.getRoomInfo(ROOM_ID);
            expect(roomInfo.exists).to.be.true;
            expect(roomInfo.organizer).to.equal(organizer.address);
            expect(roomInfo.isOpen).to.be.true;
            expect(roomInfo.balance).to.equal(tipAmount);
        });

        it("Should create SEPARATE room if different organizer is used (Namespacing)", async function () {
            const tipAmount = ethers.parseEther("1");

            // 1. Tip for Organizer A -> Creates Room A
            await tipping.connect(tipper1).tip(ROOM_ID_STRING, organizer.address, { value: tipAmount });

            // 2. Tip for Tipper B (as organizer) -> Creates Room B
            // Even though ROOM_ID_STRING is the same, the organizer is different
            const otherOrganizer = tipper2;
            const otherRoomId = await tipping.getRoomId(ROOM_ID_STRING, otherOrganizer.address);

            await expect(
                tipping.connect(tipper2).tip(ROOM_ID_STRING, otherOrganizer.address, { value: tipAmount })
            ).to.emit(tipping, "RoomInitialized")
                .withArgs(otherRoomId, otherOrganizer.address);

            // Verify separation
            const roomA = await tipping.getRoomInfo(ROOM_ID);
            const roomB = await tipping.getRoomInfo(otherRoomId);

            expect(roomA.organizer).to.equal(organizer.address);
            expect(roomB.organizer).to.equal(otherOrganizer.address);
            expect(roomA.balance).to.equal(tipAmount);
            expect(roomB.balance).to.equal(tipAmount);
        });
    });

    describe("Tipping", function () {
        beforeEach(async function () {
            // Initialize room with first tip
            await tipping.connect(tipper1).tip(ROOM_ID_STRING, organizer.address, { value: ethers.parseEther("0.5") });
        });

        it("Should accept tips and update balance", async function () {
            const tipAmount = ethers.parseEther("1");

            await expect(
                tipping.connect(tipper2).tip(ROOM_ID_STRING, organizer.address, { value: tipAmount })
            ).to.emit(tipping, "TipReceived")
                .withArgs(ROOM_ID, tipper2.address, tipAmount);

            const roomInfo = await tipping.getRoomInfo(ROOM_ID);
            expect(roomInfo.balance).to.equal(ethers.parseEther("1.5"));
        });

        it("Should track user tips correctly", async function () {
            await tipping.connect(tipper1).tip(ROOM_ID_STRING, organizer.address, { value: ethers.parseEther("0.5") });
            await tipping.connect(tipper1).tip(ROOM_ID_STRING, organizer.address, { value: ethers.parseEther("0.5") });

            // Total from tipper1: 0.5 (init) + 0.5 + 0.5 = 1.5
            expect(await tipping.getUserTips(ROOM_ID, tipper1.address)).to.equal(ethers.parseEther("1.5"));
        });

        it("Should reject tips below minimum", async function () {
            const tooSmall = ethers.parseEther("0.0001"); // Below 0.001 minimum

            await expect(
                tipping.connect(tipper1).tip(ROOM_ID_STRING, organizer.address, { value: tooSmall })
            ).to.be.revertedWithCustomError(tipping, "TipTooSmall");
        });

        it("Should reject zero address organizer", async function () {
            await expect(
                tipping.connect(tipper1).tip("new-room", ethers.ZeroAddress, { value: ethers.parseEther("1") })
            ).to.be.revertedWithCustomError(tipping, "ZeroAddress");
        });
    });

    describe("Withdrawal (Organizer pays gas)", function () {
        const TIP_AMOUNT = ethers.parseEther("10");

        beforeEach(async function () {
            await tipping.connect(tipper1).tip(ROOM_ID_STRING, organizer.address, { value: TIP_AMOUNT });
        });

        it("Should allow organizer to withdraw (closes room + accumulates fee)", async function () {
            const expectedFee = TIP_AMOUNT / 10n;
            const expectedOrganizer = TIP_AMOUNT - expectedFee;

            const orgBalanceBefore = await ethers.provider.getBalance(organizer.address);
            const platformBalanceBefore = await ethers.provider.getBalance(platformWallet.address); // Should not change
            const contractBalanceBefore = await ethers.provider.getBalance(await tipping.getAddress());

            // Check unclaimed fees before
            expect(await tipping.unclaimedPlatformFees()).to.equal(0);

            const tx = await tipping.connect(organizer).closeAndWithdraw(ROOM_ID_STRING);
            const receipt = await tx.wait();
            const gasUsed = receipt.gasUsed * receipt.gasPrice;

            const orgBalanceAfter = await ethers.provider.getBalance(organizer.address);
            const platformBalanceAfter = await ethers.provider.getBalance(platformWallet.address);
            const contractBalanceAfter = await ethers.provider.getBalance(await tipping.getAddress());

            // 1. Organizer received their share (minus gas)
            expect(orgBalanceAfter).to.equal(orgBalanceBefore + expectedOrganizer - gasUsed);

            // 2. Platform wallet did NOT receive fee yet
            expect(platformBalanceAfter).to.equal(platformBalanceBefore);

            // 3. Contract KEPT the fee
            expect(contractBalanceAfter).to.equal(contractBalanceBefore - expectedOrganizer);
            expect(await tipping.unclaimedPlatformFees()).to.equal(expectedFee);

            // 4. Room is closed
            const roomInfo = await tipping.getRoomInfo(ROOM_ID);
            expect(roomInfo.isOpen).to.be.false;
            expect(roomInfo.balance).to.equal(0);
        });

        it("Should fail if not organizer", async function () {
            // Tipper 1 tries to withdraw using the string ID
            // Since withdraw derives ID from msg.sender, this attempts to withdraw from ROOM(tipper1, id)
            // That room does not exist.
            await expect(
                tipping.connect(tipper1).closeAndWithdraw(ROOM_ID_STRING)
            ).to.be.revertedWithCustomError(tipping, "RoomNotExists");
        });
    });

    describe("Platform Fee Withdrawal", function () {
        const TIP_AMOUNT = ethers.parseEther("10");

        beforeEach(async function () {
            await tipping.connect(tipper1).tip(ROOM_ID_STRING, organizer.address, { value: TIP_AMOUNT });
            // Organizer withdraws, causing fees to accumulate
            await tipping.connect(organizer).closeAndWithdraw(ROOM_ID_STRING);
        });

        it("Should allow owner to withdraw accumulated fees", async function () {
            const expectedFee = TIP_AMOUNT / 10n;

            // Check accumulated fees
            expect(await tipping.unclaimedPlatformFees()).to.equal(expectedFee);

            const platformBalanceBefore = await ethers.provider.getBalance(platformWallet.address);

            // Withdraw fees
            await expect(
                tipping.connect(owner).withdrawPlatformFees()
            ).to.emit(tipping, "PlatformFeesWithdrawn")
                .withArgs(platformWallet.address, expectedFee);

            const platformBalanceAfter = await ethers.provider.getBalance(platformWallet.address);

            // Platform wallet received the fees
            expect(platformBalanceAfter).to.equal(platformBalanceBefore + expectedFee);

            // Unclaimed fees reset to 0
            expect(await tipping.unclaimedPlatformFees()).to.equal(0);
        });

        it("Should revert if no fees to withdraw", async function () {
            // Withdraw once
            await tipping.connect(owner).withdrawPlatformFees();

            // Try again
            await expect(
                tipping.connect(owner).withdrawPlatformFees()
            ).to.be.revertedWithCustomError(tipping, "NoBalance");
        });

        it("Should revert if not owner calls", async function () {
            await expect(
                tipping.connect(organizer).withdrawPlatformFees()
            ).to.be.revertedWithCustomError(tipping, "OwnableUnauthorizedAccount");
        });
    });
});
