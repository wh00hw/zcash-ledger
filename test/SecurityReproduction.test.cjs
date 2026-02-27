const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Security Check: Room Front-Running", function () {
    let tipping;
    let creator;
    let attacker;
    let victim_tipper;
    let platformWallet;

    beforeEach(async function () {
        [creator, attacker, victim_tipper, platformWallet] = await ethers.getSigners();

        const EavesdropTipping = await ethers.getContractFactory("EavesdropTipping");
        tipping = await upgrades.deployProxy(
            EavesdropTipping,
            [platformWallet.address],
            { initializer: "initialize", kind: "uups" }
        );
        await tipping.waitForDeployment();
    });

    it("Should PREVENT attacker from hijacking room", async function () {
        const roomIdentifier = "secret-room-123";
        // Off-chain calculation of what the legitimate room ID should be
        const legitRoomId = await tipping.getRoomId(roomIdentifier, creator.address);

        // 1. Attacker tries to hijack by tipping "secret-room-123" but submitting THEMSELVES as organizer
        await tipping.connect(attacker).tip(roomIdentifier, attacker.address, { value: ethers.parseEther("0.001") });

        // 2. This should CREATE a room for the ATTACKER (derived from attacker address)
        const attackerRoomId = await tipping.getRoomId(roomIdentifier, attacker.address);
        const attackerRoomInfo = await tipping.getRoomInfo(attackerRoomId);

        expect(attackerRoomInfo.organizer).to.equal(attacker.address);
        expect(attackerRoomInfo.exists).to.be.true;

        // 3. BUT the LEGITIMATE room ID should NOT exist yet
        const legitRoomInfo = await tipping.getRoomInfo(legitRoomId);
        expect(legitRoomInfo.exists).to.be.false;

        // 4. Victim tips the REAL creator
        await tipping.connect(victim_tipper).tip(roomIdentifier, creator.address, { value: ethers.parseEther("10.0") });

        // 5. Legitimate room should now be initialized with CREATOR as organizer
        const newLegitRoomInfo = await tipping.getRoomInfo(legitRoomId);
        expect(newLegitRoomInfo.exists).to.be.true;
        expect(newLegitRoomInfo.organizer).to.equal(creator.address);
        expect(newLegitRoomInfo.balance).to.equal(ethers.parseEther("10.0"));

        // 6. Attacker tries to withdraw "secret-room-123" expecting to steal funds
        // They call withdraw("secret-room-123")
        // The contract derives ID from msg.sender (attacker) + "secret-room-123" -> attackerRoomId
        // They withdraw THEIR OWN 0.001 AVAX, not the victim's 10 AVAX

        const balanceBefore = await ethers.provider.getBalance(attacker.address);
        await tipping.connect(attacker).withdraw(roomIdentifier);
        const balanceAfter = await ethers.provider.getBalance(attacker.address);

        // Balance increases by ~0.001 (minus fees)
        expect(balanceAfter).to.be.closeTo(balanceBefore + ethers.parseEther("0.001"), ethers.parseEther("0.001"));

        // 7. Creator can withdraw correctly
        // Creator calls withdraw("secret-room-123") -> derives legitRoomId
        await expect(
            tipping.connect(creator).withdraw(roomIdentifier)
        ).to.not.be.reverted;
    });
});
