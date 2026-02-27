const { ethers, upgrades } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();

    console.log("Upgrading contract with account:", deployer.address);

    const proxyAddress = process.env.TIPPING_CONTRACT_ADDRESS;
    if (!proxyAddress) {
        throw new Error("TIPPING_CONTRACT_ADDRESS not set in environment");
    }

    console.log("Proxy address:", proxyAddress);

    // Get current implementation
    const currentImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);
    console.log("Current implementation:", currentImpl);

    // Deploy new implementation
    const EavesdropTippingV2 = await ethers.getContractFactory("EavesdropTipping");

    console.log("\nUpgrading to new implementation...");
    const upgraded = await upgrades.upgradeProxy(proxyAddress, EavesdropTippingV2, {
        kind: "uups",
    });

    await upgraded.waitForDeployment();

    const newImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);

    console.log("\n✅ Upgrade successful!");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("Proxy address (unchanged):", proxyAddress);
    console.log("Old implementation:       ", currentImpl);
    console.log("New implementation:       ", newImpl);
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

    // Verify new version
    const version = await upgraded.version();
    console.log("Contract version:         ", version);
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
