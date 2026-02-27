const { ethers, upgrades } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();

    console.log("Deploying contracts with account:", deployer.address);
    console.log("Account balance:", (await ethers.provider.getBalance(deployer.address)).toString());

    // Platform fee recipient - CHANGE THIS before mainnet deployment
    // Platform fee recipient - CHANGE THIS before mainnet deployment
    const platformFeeRecipient = process.env.PLATFORM_FEE_WALLET || deployer.address;
    console.log("Platform fee recipient:", platformFeeRecipient);

    // Deploy UUPS Proxy
    const EavesdropTipping = await ethers.getContractFactory("EavesdropTipping");

    console.log("\nDeploying EavesdropTipping proxy...");
    const tipping = await upgrades.deployProxy(
        EavesdropTipping,
        [platformFeeRecipient],
        {
            initializer: "initialize",
            kind: "uups",
        }
    );

    await tipping.waitForDeployment();
    const proxyAddress = await tipping.getAddress();
    const implementationAddress = await upgrades.erc1967.getImplementationAddress(proxyAddress);

    console.log("\n✅ Deployment successful!");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("Proxy address:          ", proxyAddress);
    console.log("Implementation address: ", implementationAddress);
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

    // Verify contract version
    const version = await tipping.version();
    console.log("Contract version:       ", version);

    // Verify configuration
    console.log("\nConfiguration:");
    console.log("  Platform Fee Recipient:", await tipping.platformFeeRecipient());
    console.log("  Platform Fee:          ", (await tipping.PLATFORM_FEE_BPS()).toString(), "bps (10%)");

    // Log for easy .env update
    console.log("\n📋 Add to your .env file:");
    console.log(`TIPPING_CONTRACT_ADDRESS=${proxyAddress}`);
    console.log("\n⚠️  IMPORTANT: Platform fees are now accumulated in the contract.");
    console.log("   Recommended: Keep at least 1 AVAX for gas fees");

    return { proxyAddress, implementationAddress };
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
