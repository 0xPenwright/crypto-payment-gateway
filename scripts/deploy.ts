import { ethers, network, run } from "hardhat";

// Per-chain canonical token addresses for the post-deploy allowlist.
const USDT_BY_CHAIN: Record<string, string> = {
  baseSepolia: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", // USDC on Base Sepolia (no canonical USDT)
  polygon:     "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
  mainnet:     "0xdAC17F958D2ee523a2206206994597C13D831ec7",
};

async function main() {
  const [deployer] = await ethers.getSigners();
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Deployer: ${deployer.address}`);
  console.log(`Balance:  ${ethers.formatEther(balance)} ETH`);
  console.log(`Network:  ${network.name}`);

  const Factory = await ethers.getContractFactory("InvoiceVault");
  const vault = await Factory.deploy(deployer.address);
  await vault.waitForDeployment();
  const address = await vault.getAddress();
  console.log(`\nInvoiceVault deployed at: ${address}`);

  // Allowlist the canonical stablecoin for this chain, if known.
  const stableCoin = USDT_BY_CHAIN[network.name];
  if (stableCoin) {
    const tx = await vault.setTokenAllowed(stableCoin, true);
    await tx.wait();
    console.log(`Allowlisted ${stableCoin}`);
  } else {
    console.log("\n(no known stablecoin for this chain — allowlist manually via setTokenAllowed)");
  }

  if (network.name !== "hardhat" && process.env.BASESCAN_API_KEY) {
    console.log("\nVerifying on Basescan...");
    try {
      await run("verify:verify", { address, constructorArguments: [deployer.address] });
      console.log("Verified.");
    } catch (e: any) {
      console.log(`Verification skipped: ${e.message}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
