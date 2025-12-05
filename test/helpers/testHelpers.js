const { ethers } = require("hardhat");

async function getFutureTimestamp(days = 1) {
  const block = await ethers.provider.getBlock("latest");
  return BigInt(block.timestamp) + BigInt(3600 * 24 * days);
}

async function getFutureTimestampHours(hours = 24) {
  const block = await ethers.provider.getBlock("latest");
  return BigInt(block.timestamp) + BigInt(3600 * hours);
}

module.exports = { getFutureTimestamp, getFutureTimestampHours };

