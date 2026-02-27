/**
 * Tipping Service for Eavesdrop
 * 
 * Handles all blockchain-related operations for the tipping system.
 * 
 * Mode:
 * READ-ONLY for users - Transaction data is built for clients to sign
 */

import { ethers } from 'ethers';

// Contract ABI - only the functions we need
// Contract ABI - only the functions we need
const TIPPING_ABI = [
    // Read functions
    "function getRoomInfo(bytes32 roomId) view returns (address organizer, uint256 balance, uint256 totalTipped, bool isOpen, bool exists)",
    "function getUserTips(bytes32 roomId, address user) view returns (uint256)",
    "function getRoomId(string roomIdentifier, address organizer) pure returns (bytes32)",
    "function platformFeeRecipient() view returns (address)",
    "function unclaimedPlatformFees() view returns (uint256)",
    "function PLATFORM_FEE_BPS() view returns (uint256)",
    "function MAX_BPS() view returns (uint256)",
    "function MIN_TIP_AMOUNT() view returns (uint256)",
    "function paused() view returns (bool)",

    // Write functions (for tx building - user signs)
    "function tip(string roomIdentifier, address organizer) payable",
    "function closeAndWithdraw(string roomIdentifier)",
    "function withdrawPlatformFees()",

    // Events
    "event RoomInitialized(bytes32 indexed roomId, address indexed organizer)",
    "event TipReceived(bytes32 indexed roomId, address indexed tipper, uint256 amount)",
    "event RoomClosed(bytes32 indexed roomId)",
    "event Withdrawal(bytes32 indexed roomId, address indexed organizer, uint256 amount, uint256 platformFee)",
    "event PlatformFeesWithdrawn(address indexed recipient, uint256 amount)"
];

class TippingService {
    constructor() {
        this.provider = null;
        this.contract = null;
        this.contractAddress = null;
        this.initialized = false;
    }

    /**
     * Initialize the service with RPC and contract address
     */
    async initialize() {
        // Prevent double initialization
        if (this.initialized) {
            console.log('[TIPPING] Already initialized, skipping...');
            return true;
        }

        const rpcUrl = process.env.AVAX_RPC_URL || "https://api.avax.network/ext/bc/C/rpc";
        const contractAddress = process.env.TIPPING_CONTRACT_ADDRESS;

        if (!contractAddress) {
            console.warn('[TIPPING] Contract address not configured - tipping features disabled');
            return false;
        }

        try {
            this.provider = new ethers.JsonRpcProvider(rpcUrl);
            this.contractAddress = contractAddress;
            this.contract = new ethers.Contract(contractAddress, TIPPING_ABI, this.provider);

            // Verify connection
            const network = await this.provider.getNetwork();
            console.log(`✅ [TIPPING] Connected to chain ${network.chainId}`);

            // Verify contract
            const isPaused = await this.contract.paused();
            console.log(`✅ [TIPPING] Contract ${contractAddress.slice(0, 10)}... ready (paused: ${isPaused})`);

            this.initialized = true;
            return true;
        } catch (error) {
            console.error('[TIPPING] Failed to initialize:', error.message);
            return false;
        }
    }

    /**
     * Check if service is ready
     */
    isReady() {
        return this.initialized && this.contract !== null;
    }

    // ============ Read Functions ============

    /**
     * Get room information from the contract
     * @param {string} roomIdString - Room identifier (e.g., "abc123")
     * @param {string} organizerAddress - Address of the room organizer (REQUIRED for ID derivation)
     */
    async getRoomInfo(roomIdString, organizerAddress) {
        if (!this.isReady()) return null;
        if (!organizerAddress) {
            console.warn('[TIPPING] getRoomInfo missing organizerAddress');
            return null;
        }

        try {
            const roomIdBytes = this.calculateRoomId(roomIdString, organizerAddress);
            const info = await this.contract.getRoomInfo(roomIdBytes);

            return {
                organizer: info.organizer,
                balance: ethers.formatEther(info.balance),
                balanceWei: info.balance.toString(),
                totalTipped: ethers.formatEther(info.totalTipped),
                totalTippedWei: info.totalTipped.toString(),
                isOpen: info.isOpen,
                exists: info.exists
            };
        } catch (error) {
            console.error('[TIPPING] getRoomInfo error:', error.message);
            return null;
        }
    }

    /**
     * Get user's tips for a specific room
     */
    async getUserTips(roomIdString, organizerAddress, userAddress) {
        if (!this.isReady()) return null;
        if (!organizerAddress) return null;

        try {
            const roomIdBytes = this.calculateRoomId(roomIdString, organizerAddress);
            const tips = await this.contract.getUserTips(roomIdBytes, userAddress);

            return {
                amount: ethers.formatEther(tips),
                amountWei: tips.toString()
            };
        } catch (error) {
            console.error('[TIPPING] getUserTips error:', error.message);
            return null;
        }
    }

    /**
     * Get contract constants and estimated gas price
     */
    async getContractConstants() {
        if (!this.isReady()) return null;

        try {
            const [platformFee, maxBps, minTip, paused] = await Promise.all([
                this.contract.PLATFORM_FEE_BPS(),
                this.contract.MAX_BPS(),
                this.contract.MIN_TIP_AMOUNT(),
                this.contract.paused()
            ]);

            // Estimate current gas price
            const feeData = await this.provider.getFeeData();
            const gasPrice = feeData.gasPrice || ethers.parseUnits("30", "gwei");

            return {
                platformFeeBps: Number(platformFee),
                platformFeePercent: Number(platformFee) / 100,
                maxBps: Number(maxBps),
                minTipAvax: ethers.formatEther(minTip),
                minTipWei: minTip.toString(),
                currentGasPriceWei: gasPrice.toString(),
                currentGasPriceGwei: ethers.formatUnits(gasPrice, "gwei"),
                paused
            };
        } catch (error) {
            console.error('[TIPPING] getContractConstants error:', error.message);
            return null;
        }
    }

    // ============ Transaction Building (User Signs) ============

    /**
     * Build a tip transaction (unsigned)
     */
    buildTipTransaction(roomIdString, organizerAddress, amountAvax) {
        if (!this.isReady()) return null;

        try {
            // Note: Contract now takes string + organizer directly
            const amountWei = ethers.parseEther(amountAvax);

            // CRITICAL FIX: The contract derives roomId using keccak256(abi.encodePacked(organizer, roomIdentifier)).
            // Redis stores the wallet in lowercase. We must pass the properly checksummed address 
            // to ensure the derived bytes32 exactly matches what happens during closeAndWithdraw 
            // when msg.sender (which is checksummed by the node) is used.
            const checksummedOrganizer = ethers.getAddress(organizerAddress);

            const data = this.contract.interface.encodeFunctionData('tip', [
                roomIdString,
                checksummedOrganizer
            ]);

            return {
                to: this.contractAddress,
                data,
                value: amountWei.toString()
            };
        } catch (error) {
            console.error('[TIPPING] buildTipTransaction error:', error.message);
            return null;
        }
    }

    /**
     * Build closeAndWithdraw transaction (unsigned)
     */
    buildCloseAndWithdrawTransaction(roomIdString) {
        if (!this.isReady()) return null;

        try {
            // Note: Contract now takes string identifier
            const data = this.contract.interface.encodeFunctionData('closeAndWithdraw', [
                roomIdString
            ]);

            return {
                to: this.contractAddress,
                data,
                value: "0"
            };
        } catch (error) {
            console.error('[TIPPING] buildCloseAndWithdrawTransaction error:', error.message);
            return null;
        }
    }

    /**
     * Verify a withdrawal/close transaction was successful
     */
    async verifyWithdrawalTransaction(txHash) {
        if (!this.isReady()) return null;

        try {
            // Wait for transaction to be mined (max 30s)
            const receipt = await this.provider.waitForTransaction(txHash, 1, 30000);

            if (!receipt) {
                return { verified: false, reason: 'Transaction not found or timed out' };
            }

            if (receipt.status !== 1) {
                return { verified: false, reason: 'Transaction reverted' };
            }

            // Check for RoomClosed event
            const roomClosedEvent = receipt.logs
                .map(log => {
                    try {
                        return this.contract.interface.parseLog(log);
                    } catch {
                        return null;
                    }
                })
                .find(parsed => parsed?.name === 'RoomClosed');

            if (!roomClosedEvent) {
                return { verified: false, reason: 'RoomClosed event not found' };
            }

            return {
                verified: true,
                roomId: roomClosedEvent.args.roomId,
                blockNumber: receipt.blockNumber
            };
        } catch (error) {
            console.error('[TIPPING] verifyWithdrawalTransaction error:', error.message);
            return { verified: false, reason: error.message };
        }
    }

    // ============ Transaction Verification ============

    /**
     * Verify a tip transaction was successful
     */
    async verifyTipTransaction(txHash) {
        if (!this.isReady()) return null;

        try {
            // Wait for transaction to be mined (max 30s)
            const receipt = await this.provider.waitForTransaction(txHash, 1, 30000);

            if (!receipt) {
                return { verified: false, reason: 'Transaction not found or timed out' };
            }

            if (receipt.status !== 1) {
                return { verified: false, reason: 'Transaction reverted' };
            }

            // Parse TipReceived event
            const tipEvent = receipt.logs
                .map(log => {
                    try {
                        return this.contract.interface.parseLog(log);
                    } catch {
                        return null;
                    }
                })
                .find(parsed => parsed?.name === 'TipReceived');

            if (!tipEvent) {
                return { verified: false, reason: 'TipReceived event not found' };
            }

            return {
                verified: true,
                roomId: tipEvent.args.roomId,
                tipper: tipEvent.args.tipper,
                amount: ethers.formatEther(tipEvent.args.amount),
                amountWei: tipEvent.args.amount.toString(),
                blockNumber: receipt.blockNumber
            };
        } catch (error) {
            console.error('[TIPPING] verifyTipTransaction error:', error.message);
            return { verified: false, reason: error.message };
        }
    }

    // ============ Utility Functions ============

    calculateRoomId(roomIdString, organizerAddress) {
        return ethers.solidityPackedKeccak256(
            ['address', 'string'],
            [ethers.getAddress(organizerAddress), roomIdString]
        );
    }

    getContractAddress() {
        return this.contractAddress;
    }

    getChainId() {
        return this.provider.getNetwork().then(n => Number(n.chainId));
    }
}

export default new TippingService();
