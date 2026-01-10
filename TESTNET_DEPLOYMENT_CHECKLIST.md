# SEDA Testnet Deployment Checklist

## Prerequisites (Get from SEDA Team)

- [ ] SEDA Fast Program application submitted (if applicable)
- [ ] Testnet network confirmed (e.g., Sepolia, Arbitrum Sepolia)
- [ ] SEDA Prover Contract testnet address obtained
- [ ] Testnet faucet access for request fees
- [ ] RPC endpoint configured

## Oracle Program Development

- [ ] Build first Oracle Program (sports data - NHL)
  - Fetch game data from NHL API
  - Parse and verify game is final
  - Return winning team (0 or 1)
  - Handle errors gracefully

- [ ] Test Oracle Program locally with SEDA dev tools
- [ ] Deploy Oracle Program to SEDA testnet
- [ ] Get Oracle Program ID from SEDA registry
- [ ] Test Oracle Program with sample requests

## Smart Contract Deployment

- [ ] Update `hardhat.config.js` with testnet network
- [ ] Get testnet ETH for deployment
- [ ] Get testnet USDC (or deploy mock)
- [ ] Deploy contracts to testnet:
  1. Mock USDC (if needed)
  2. ConditionalTokens
  3. FPMM Implementation
  4. MarketFactory
  5. Router
  6. SEDAResolutionModule (with real SEDA Prover address)

- [ ] Verify all contracts on block explorer
- [ ] Register SEDAResolutionModule with MarketFactory
- [ ] Register Oracle Program with SEDAResolutionModule

## Integration Testing

- [ ] Create test market with SEDA oracle
- [ ] Wait for real game to finish
- [ ] Request resolution with real SEDA fee
- [ ] Verify SEDA network processes request
- [ ] Fulfill resolution with verified result
- [ ] Verify market resolves correctly
- [ ] Test claiming winnings

## Documentation Updates

- [ ] Update deployment guide with testnet addresses
- [ ] Document testnet-specific configurations
- [ ] Create troubleshooting guide for common issues
- [ ] Record demo video of testnet flow

## Marketing Preparation

- [ ] Prepare announcement thread for Twitter
- [ ] Write technical blog post about integration
- [ ] Create demo screenshots/videos
- [ ] Coordinate announcement timing with SEDA team
- [ ] Prepare case study content

## Mainnet Readiness

- [ ] Security audit (if required)
- [ ] Performance testing under load
- [ ] Gas optimization review
- [ ] Mainnet deployment plan
- [ ] Risk mitigation strategy
- [ ] Monitoring/alerting setup

## Timeline

**Week 1-2: Testnet Deployment**
- Get SEDA testnet info
- Build & deploy Oracle Program
- Deploy smart contracts to testnet
- Initial testing

**Week 3-4: Testing & Refinement**
- Extensive testnet testing with real games
- Bug fixes and optimizations
- Documentation updates
- Marketing content creation

**Week 5-6: Mainnet Preparation**
- Final security review
- Mainnet deployment
- Coordinated launch with SEDA
- Marketing campaign

## Support Needed from SEDA

1. **Technical**:
   - Oracle Program development guidance
   - Testnet access and configuration
   - Debugging support for integration issues

2. **Marketing**:
   - Joint announcement coordination
   - Cross-promotion on SEDA channels
   - Case study collaboration
   - Developer spotlight/feature

3. **Partnership**:
   - Fast Program benefits (if applicable)
   - Technical office hours or dedicated support
   - Early access to new SEDA features
