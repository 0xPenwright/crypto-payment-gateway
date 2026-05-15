import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

const PRIVATE_KEY = process.env.PRIVATE_KEY ?? "0x" + "11".repeat(32);
const BASE_SEPOLIA_RPC = process.env.BASE_SEPOLIA_RPC ?? "https://sepolia.base.org";
const POLYGON_RPC = process.env.POLYGON_RPC ?? "https://polygon-rpc.com";
const BASESCAN_API_KEY = process.env.BASESCAN_API_KEY ?? "";
const POLYGONSCAN_API_KEY = process.env.POLYGONSCAN_API_KEY ?? "";

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.23",
    settings: {
      optimizer: { enabled: true, runs: 1_000_000 },
    },
  },
  networks: {
    hardhat: { chainId: 31337 },
    baseSepolia: { url: BASE_SEPOLIA_RPC, accounts: [PRIVATE_KEY], chainId: 84532 },
    polygon: { url: POLYGON_RPC, accounts: [PRIVATE_KEY], chainId: 137 },
  },
  etherscan: {
    apiKey: { baseSepolia: BASESCAN_API_KEY, polygon: POLYGONSCAN_API_KEY },
    customChains: [
      {
        network: "baseSepolia",
        chainId: 84532,
        urls: {
          apiURL: "https://api-sepolia.basescan.org/api",
          browserURL: "https://sepolia.basescan.org",
        },
      },
    ],
  },
};

export default config;
