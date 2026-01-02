# How to Upgrade Contracts Directly (Block Explorer)

## Yes, you CAN call upgradeTo() directly!

The `upgradeTo()` function is available in the implementation contract's ABI. You can call it directly on the proxy address.

## Why you don't see it on the explorer

When you look at the proxy address on a block explorer, you might not see `upgradeTo()` because:
- The proxy contract itself (ERC1967Proxy) doesn't have that function
- The function is in the **implementation contract** (MarketFactory, Router, etc.)
- The proxy **delegates** all calls to the implementation

## How to call it

### On Block Explorer (Arbiscan, etc.)

1. **Go to your PROXY address** (e.g., `0xEe34408Cd579B410C9bf61A473671477Fdb3C2a2`)

2. **Click "Contract" tab**

3. **Click "Write Contract"**

4. **Connect your wallet** (must be the owner!)

5. **Find `upgradeTo` function** - it should be there if you use the implementation contract's ABI

6. **Enter the new implementation address**

7. **Click "Write"**

### If you don't see upgradeTo() on the explorer:

You need to **verify the contract with the implementation ABI**:

1. On Arbiscan, go to "Contract" tab
2. Click "Verify and Publish"
3. Use the **MarketFactory.sol** source code (not the proxy)
4. Verify it
5. Now you'll see all functions including `upgradeTo()`

### Using Script (Easier)

```javascript
// Deploy new implementation
const Factory = await ethers.getContractFactory("MarketFactory");
const newImpl = await Factory.deploy();
await newImpl.waitForDeployment();
const newImplAddress = await newImpl.getAddress();

// Call upgradeTo on proxy
const factory = Factory.attach(proxyAddress); // Use proxy address!
await factory.upgradeTo(newImplAddress);
```

## Important Points

✅ **Use implementation contract's ABI** (MarketFactory.sol)  
✅ **Call on proxy address** (the address users interact with)  
✅ **Only owner can upgrade**  
✅ **Proxy delegates to implementation** - that's why it works!

## Your Proxy Addresses

- **MarketFactory Proxy**: `0xEe34408Cd579B410C9bf61A473671477Fdb3C2a2`
- **Router Proxy**: `0x2A7A9F493d4cF7478c4B485e17a7EBeF33844B62`
- **SEDA Module Proxy**: `0xFfd2F1A74Db5a24c00561aa518C146D246e1F61E`

## Quick Test

Run this to see the upgradeTo function:
```bash
npx hardhat run scripts/upgrade-direct-call.js --network arbitrumSepolia
```

