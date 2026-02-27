const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("EavesdropTipping - Multi-Room Scenarios", function () {
    let tipping;
    let owner;
    let creatorA;
    let creatorB;
    let tipper;
    let platformWallet;
    let relayer;

    const ROOM_ID_A_STR = "room-A";
    const ROOM_ID_B_STR = "room-B";
    let ROOM_ID_A; // Bound to Creator A
    let ROOM_ID_B; // Bound to Creator B
    let ROOM_ID_B_FOR_A; // Room B but bound to Creator A (if A created it)

    beforeEach(async function () {
        [owner, creatorA, creatorB, tipper, platformWallet, relayer] = await ethers.getSigners();

        const EavesdropTipping = await ethers.getContractFactory("EavesdropTipping");
        tipping = await upgrades.deployProxy(
            EavesdropTipping,
            [platformWallet.address],
            { initializer: "initialize", kind: "uups" }
        );
        await tipping.waitForDeployment();

        ROOM_ID_A = await tipping.getRoomId(ROOM_ID_A_STR, creatorA.address);
        ROOM_ID_B = await tipping.getRoomId(ROOM_ID_B_STR, creatorB.address);
        ROOM_ID_B_FOR_A = await tipping.getRoomId(ROOM_ID_B_STR, creatorA.address);
    });

    it("Should handle multiple rooms with different creators correctly AND distinct IDs", async function () {
        // 1. Tip Room A (Creator A)
        await tipping.connect(tipper).tip(ROOM_ID_A_STR, creatorA.address, { value: ethers.parseEther("1.0") });

        // 2. Tip Room B (Creator B)
        await tipping.connect(tipper).tip(ROOM_ID_B_STR, creatorB.address, { value: ethers.parseEther("2.0") });

        // Verify Init States
        const roomA = await tipping.getRoomInfo(ROOM_ID_A);
        const roomB = await tipping.getRoomInfo(ROOM_ID_B);

        expect(roomA.organizer).to.equal(creatorA.address);
        expect(roomA.totalTipped).to.equal(ethers.parseEther("1.0"));

        expect(roomB.organizer).to.equal(creatorB.address);
        expect(roomB.totalTipped).to.equal(ethers.parseEther("2.0"));
    });

    it("Should isolate withdrawals between rooms", async function () {
        // Setup Balance Checks
        const initialBalA = await ethers.provider.getBalance(creatorA.address);
        const initialBalB = await ethers.provider.getBalance(creatorB.address);
        const initialBalPlatform = await ethers.provider.getBalance(platformWallet.address);

        // 1. Tip both rooms
        const tipA = ethers.parseEther("10.0");
        const tipB = ethers.parseEther("20.0");

        await tipping.connect(tipper).tip(ROOM_ID_A_STR, creatorA.address, { value: tipA });
        await tipping.connect(tipper).tip(ROOM_ID_B_STR, creatorB.address, { value: tipB });

        // 2. Creator A withdraws (calls with string ID)
        const txA = await tipping.connect(creatorA).closeAndWithdraw(ROOM_ID_A_STR);
        const receiptA = await txA.wait();
        const gasUsedA = receiptA.gasUsed * receiptA.gasPrice;

        // Verify Room A Closed, Room B Open
        const infoA = await tipping.getRoomInfo(ROOM_ID_A);
        const infoBBefore = await tipping.getRoomInfo(ROOM_ID_B);

        expect(infoA.isOpen).to.be.false;
        expect(infoBBefore.isOpen).to.be.true;

        // Verify Balance A
        const finalBalA = await ethers.provider.getBalance(creatorA.address);
        const expectedNetA = tipA * 90n / 100n; // 90%

        expect(finalBalA).to.equal(initialBalA + expectedNetA - gasUsedA);

        // 3. Creator B withdraws
        const txB = await tipping.connect(creatorB).closeAndWithdraw(ROOM_ID_B_STR);
        const receiptB = await txB.wait();
        const gasUsedB = receiptB.gasUsed * receiptB.gasPrice;

        // Verify Room B Closed
        const infoB = await tipping.getRoomInfo(ROOM_ID_B);
        expect(infoB.isOpen).to.be.false;

        // Verify Balance B
        const finalBalB = await ethers.provider.getBalance(creatorB.address);
        const expectedNetB = tipB * 90n / 100n; // 90%

        expect(finalBalB).to.equal(initialBalB + expectedNetB - gasUsedB);

        // Verify Platform Fees (Accumulated in Contract, NOT sent to wallet yet)
        const finalBalPlatform = await ethers.provider.getBalance(platformWallet.address);
        const expectedFeeA = tipA * 10n / 100n;
        const expectedFeeB = tipB * 10n / 100n;

        // Wallet balance should NOT change
        expect(finalBalPlatform).to.equal(initialBalPlatform);

        // Contract should track accumulated fees
        const unclaimedFees = await tipping.unclaimedPlatformFees();
        expect(unclaimedFees).to.equal(expectedFeeA + expectedFeeB);
    });

    it("Should prevent Creator A from withdrawing Room B", async function () {
        // Tip Room B (Creator B)
        await tipping.connect(tipper).tip(ROOM_ID_B_STR, creatorB.address, { value: ethers.parseEther("1.0") });

        // Creator A tries to withdraw using call("room-B")
        // This will derive ID = hash(Creator A, "room-B")
        // That room DOES NOT EXIST (or is empty/not started)
        // So it should revert with RoomNotExists
        await expect(
            tipping.connect(creatorA).closeAndWithdraw(ROOM_ID_B_STR)
        ).to.be.revertedWithCustomError(tipping, "RoomNotExists");
    });

    it("Should handle multiple rooms by the SAME creator independently", async function () {
        // Creator A opens Room A and Room B

        // 1. Tip Room A (Owner: Creator A)
        await tipping.connect(tipper).tip(ROOM_ID_A_STR, creatorA.address, { value: ethers.parseEther("1.0") });

        // 2. Tip Room B (Owner: Creator A)
        await tipping.connect(tipper).tip(ROOM_ID_B_STR, creatorA.address, { value: ethers.parseEther("5.0") });

        // Verify Room States
        const roomA = await tipping.getRoomInfo(ROOM_ID_A);
        const roomB = await tipping.getRoomInfo(ROOM_ID_B_FOR_A);

        expect(roomA.organizer).to.equal(creatorA.address);
        expect(roomB.organizer).to.equal(creatorA.address);
        expect(roomA.balance).to.equal(ethers.parseEther("1.0"));
        expect(roomB.balance).to.equal(ethers.parseEther("5.0"));

        // 3. Withdraw from Room A only
        const balBefore = await ethers.provider.getBalance(creatorA.address);

        const tx = await tipping.connect(creatorA).closeAndWithdraw(ROOM_ID_A_STR);
        const receipt = await tx.wait();
        const gasUsed = receipt.gasUsed * receipt.gasPrice;

        const balAfter = await ethers.provider.getBalance(creatorA.address);
        const expectedNetA = ethers.parseEther("1.0") * 90n / 100n; // 0.9 AVAX

        // Verify Balance increased by exactly Room A's share
        expect(balAfter).to.equal(balBefore + expectedNetA - gasUsed);

        // Verify Room B is still open and untouched
        const roomBAfter = await tipping.getRoomInfo(ROOM_ID_B_FOR_A);
        expect(roomBAfter.isOpen).to.be.true;
        expect(roomBAfter.balance).to.equal(ethers.parseEther("5.0"));

        // 4. Withdraw from Room B
        await tipping.connect(creatorA).closeAndWithdraw(ROOM_ID_B_STR);
        const roomBFinal = await tipping.getRoomInfo(ROOM_ID_B_FOR_A);
        expect(roomBFinal.isOpen).to.be.false;
        expect(roomBFinal.balance).to.equal(0);
    });
});
