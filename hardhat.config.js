require("@nomicfoundation/hardhat-toolbox");
require("@openzeppelin/hardhat-upgrades");
require("hardhat-contract-sizer");
require("dotenv").config();

/**
 * @type import('hardhat/config').HardhatUserConfig
 */
module.exports = {
  solidity: {
    version: "0.8.19",
    settings: {
      optimizer: { enabled: true, runs: 1000 },
      viaIR: true,
    },
  },
  networks: {
    hardhat: {},
    localhost: { url: "http://127.0.0.1:8545" },
    ...(process.env.SEPOLIA_RPC_URL && process.env.PRIVATE_KEY
      ? {
          sepolia: {
            url: process.env.SEPOLIA_RPC_URL,
            accounts: [process.env.PRIVATE_KEY],
          },
        }
      : {}),
    ...(process.env.PRIVATE_KEY
      ? {
          hyperliquid: {
            url: process.env.HYPERLIQUID_RPC_URL || "https://rpc.hyperliquid-testnet.xyz/evm",
            accounts: [process.env.PRIVATE_KEY],
          },
          arbitrumSepolia: {
            url: process.env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc",
            accounts: [process.env.PRIVATE_KEY],
            chainId: 421614,
          },
          arbitrumOne: {
            url: process.env.ARBITRUM_ONE_RPC_URL || "https://arb1.arbitrum.io/rpc",
            accounts: [process.env.PRIVATE_KEY],
            chainId: 42161,
          },
          baseSepolia: {
            url: process.env.BASE_SEPOLIA_RPC_URL || "https://sepolia.base.org",
            accounts: [process.env.PRIVATE_KEY],
            chainId: 84532,
          },
          skaleBaseSepolia: {
            url: process.env.SKALE_BASE_SEPOLIA_RPC_URL || "https://base-sepolia-testnet.skalenodes.com/v1/jubilant-horrible-ancha",
            accounts: [process.env.PRIVATE_KEY],
            chainId: 324705682,
            // Native token: CREDIT (18 decimals)
            // Explorer: https://base-sepolia-testnet-explorer.skalenodes.com/
            // Faucet: https://base-sepolia-faucet.skale.space
          },
        }
      : {}),
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
    currency: "USD",
    coinmarketcap: process.env.COINMARKETCAP_API_KEY,
    outputFile: process.env.REPORT_GAS === "true" ? "gas-report.txt" : undefined,
    noColors: process.env.REPORT_GAS === "true",
    excludeContracts: ["Mock", "Test"],
  },
  contractSizer: {
    alphaSort: true,
    disambiguatePaths: false,
    runOnCompile: false,
    strict: true,
    only: ["^contracts/"],
  },
  etherscan: {
    apiKey: {
      arbitrumSepolia: process.env.ETHERSCAN_API_KEY || process.env.ARBISCAN_API_KEY,
      skaleBaseSepolia: process.env.BLOCKSCOUT_API_KEY || "no-api-key-needed", // Blockscout doesn't require API key
    },
    customChains: [
      {
        network: "arbitrumSepolia",
        chainId: 421614,
        urls: {
          apiURL: "https://api-sepolia.arbiscan.io/api",
          browserURL: "https://sepolia.arbiscan.io"
        }
      },
      {
        network: "skaleBaseSepolia",
        chainId: 324705682,
        urls: {
          apiURL: "https://base-sepolia-testnet-explorer.skalenodes.com/api",
          browserURL: "https://base-sepolia-testnet-explorer.skalenodes.com"
        }
      }
    ]
  },
};


