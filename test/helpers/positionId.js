const { ethers } = require("hardhat");
const { CTHelpers } = require("../../artifacts/contracts/libraries/CTHelpers.sol/CTHelpers.json");

function positionIdFor(collateralToken, conditionId, outcome) {
  const indexSet = 1 << outcome;
  const parentCollectionId = ethers.ZeroHash;
  const collectionId = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "bytes32", "uint256"], [parentCollectionId, conditionId, indexSet]));
  return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["address", "bytes32"], [collateralToken, collectionId]));
}

module.exports = { positionIdFor };

