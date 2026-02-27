const { ethers, upgrades } = require("hardhat");

async function main() {
    const proxyAddress = process.env.TIPPING_CONTRACT_ADDRESS;
    console.log("Importing proxy at:", proxyAddress);

    const EavesdropTipping = await ethers.getContractFactory("EavesdropTipping");
    await upgrades.forceImport(proxyAddress, EavesdropTipping);

    console.log("Force import successful!");
}

main().catch(console.error);
