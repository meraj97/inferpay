// scripts/deploy.js
// Deploy InferPayAgent to Arc testnet

const { ethers } = require('hardhat');

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log('Deploying with address:', deployer.address);

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log('Balance:', ethers.formatEther(balance), 'native token');

  // Arc testnet USDC contract address (check Circle docs for current value)
  const USDC_ADDRESS = process.env.ARC_USDC_ADDRESS || '0x...';
  const AGENT_TREASURY = process.env.AGENT_WALLET_ADDRESS || deployer.address;
  const COST_PER_INFERENCE = 10_000; // $0.01 USDC (6 decimals)

  console.log('\nDeploying InferPayAgent...');
  console.log('  USDC:', USDC_ADDRESS);
  console.log('  Treasury:', AGENT_TREASURY);
  console.log('  Cost per inference:', COST_PER_INFERENCE, 'micro-USDC ($0.01)');

  const InferPayAgent = await ethers.getContractFactory('InferPayAgent');
  const contract = await InferPayAgent.deploy(USDC_ADDRESS, AGENT_TREASURY, COST_PER_INFERENCE);

  await contract.waitForDeployment();
  const address = await contract.getAddress();

  console.log('\n✅ InferPayAgent deployed to:', address);
  console.log('\nAdd to your .env.local:');
  console.log(`INFERPAY_CONTRACT_ADDRESS=${address}`);

  // Verify
  console.log('\nVerifying deployment...');
  const cost = await contract.costPerInference();
  console.log('Cost per inference:', cost.toString(), 'micro-USDC');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
