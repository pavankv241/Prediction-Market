/**
 * Mint Mock Tokens to Wallet
 * 
 * This script mints Mock USDC tokens to your wallet address.
 * 
 * Usage:
 *   npx hardhat run scripts/mint-tokens.js --network arbitrumSepolia
 * 
 * To mint to a specific address:
 *   WALLET_ADDRESS=0xYourAddress npx hardhat run scripts/mint-tokens.js --network arbitrumSepolia
 */

const hre = require("hardhat");
const fs = require("fs");

async function main() {
  console.log("=".repeat(80));
  console.log("MINTING MOCK TOKENS TO WALLET");
  console.log("=".repeat(80));
  console.log();

  // Load deployed addresses
  const addressesPath = "./addresses.json";
  if (!fs.existsSync(addressesPath)) {
    throw new Error("addresses.json not found. Please deploy contracts first.");
  }
  const addresses = JSON.parse(fs.readFileSync(addressesPath, "utf8"));

  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();
  
  // Get target wallet address (from env or use deployer)
  const targetAddress = process.env.WALLET_ADDRESS || deployer.address;

  console.log("Network:", network.name);
  console.log("Chain ID:", network.chainId.toString());
  console.log("Deployer:", deployer.address);
  console.log("Target Wallet:", targetAddress);
  console.log();

  // Get Mock USDC contract
  const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
  const usdc = MockERC20.attach(addresses.collateral);

  // Check current balance
  const currentBalance = await usdc.balanceOf(targetAddress);
  console.log("Current USDC Balance:", hre.ethers.formatUnits(currentBalance, 6), "USDC");
  console.log();

  // Mint amount (default: 100,000 USDC, can be overridden with MINT_AMOUNT env var)
  const mintAmount = process.env.MINT_AMOUNT 
    ? hre.ethers.parseUnits(process.env.MINT_AMOUNT, 6)
    : hre.ethers.parseUnits("100000", 6); // 100,000 USDC

  console.log("Minting", hre.ethers.formatUnits(mintAmount, 6), "USDC to", targetAddress);
  const mintTx = await usdc.mint(targetAddress, mintAmount, { gasLimit: 150000 });
  await mintTx.wait();
  console.log("✅ Mint successful!");
  console.log();

  // Verify new balance
  const newBalance = await usdc.balanceOf(targetAddress);
  console.log("New USDC Balance:", hre.ethers.formatUnits(newBalance, 6), "USDC");
  console.log();

  // Display token info for MetaMask
  console.log("=".repeat(80));
  console.log("TOKEN INFORMATION FOR METAMASK");
  console.log("=".repeat(80));
  console.log();
  console.log("Token Address:", addresses.collateral);
  console.log("Token Symbol: USDC");
  console.log("Token Name: USD Coin");
  console.log("Decimals: 6");
  console.log();
  console.log("To add to MetaMask:");
  console.log("1. Open MetaMask");
  console.log("2. Make sure you're on Arbitrum Sepolia network");
  console.log("3. Click 'Import tokens'");
  console.log("4. Paste the Token Address:", addresses.collateral);
  console.log("5. Click 'Add Custom Token'");
  console.log();
  console.log("Or use this direct link:");
  console.log(`https://sepolia.arbiscan.io/token/${addresses.collateral}`);
  console.log("=".repeat(80));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

