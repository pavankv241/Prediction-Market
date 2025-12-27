async function main() {
    const [deployer] = await ethers.getSigners();
  
  // Deploy FPMM logic (will be used as the implementation target for per-market UUPS proxies)
  const FPMM = await ethers.getContractFactory("FixedProductMarketMaker");
  const fpmmImpl = await FPMM.deploy();
  await fpmmImpl.deployed();
  console.log("FPMM Implementation (logic):", fpmmImpl.address);

  // Deploy factory first so we can wire the router with the real factory address
  const Factory = await ethers.getContractFactory("MarketFactory");
  const factory = await upgrades.deployProxy(Factory, [
      conditionalTokensAddr,
      collateralAddr,
      deployer.address,
      fpmmImpl.address
    ], { kind: 'uups' });
  await factory.deployed();
  console.log("Factory Proxy:", factory.address);

  const Router = await ethers.getContractFactory("PredictionMarketRouter");
  const router = await upgrades.deployProxy(Router, [
      conditionalTokensAddr,
      collateralAddr,
      factory.address, // wire actual factory
      treasuryAddr,
      deployer.address
    ], { kind: 'uups' });
  await router.deployed();
  console.log("Router Proxy:", router.address);
  
    const SEDA = await ethers.getContractFactory("SEDAResolutionModule");
    const seda = await upgrades.deployProxy(SEDA, [
      sedaProverAddr,
      factory.address,
      deployer.address
    ], { kind: 'uups' });
    await seda.deployed();
    console.log("SEDA Module Proxy:", seda.address);
  
  // Link router in factory (enables trading)
  await factory.setRouter(router.address);
  }
  
  main();