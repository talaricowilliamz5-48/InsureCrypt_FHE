pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract InsureCrypt_FHE is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    address public owner;
    mapping(address => bool) public isProvider;
    mapping(address => uint256) public lastSubmissionTime;
    mapping(address => uint256) public lastDecryptionRequestTime;
    uint256 public cooldownSeconds = 60;
    bool public paused = false;
    uint256 public currentBatchId = 0;
    bool public batchOpen = false;

    struct EncryptedUserData {
        euint32 drivingScore; // e.g., 0-100, higher is better
        euint32 healthMetric; // e.g., 0-100, higher is better
        euint32 age; // Actual age
    }
    mapping(uint256 => EncryptedUserData) public encryptedData; // batchId => data

    struct DecryptionContext {
        uint256 batchId;
        bytes32 stateHash;
        bool processed;
    }
    mapping(uint256 => DecryptionContext) public decryptionContexts;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event CooldownSecondsSet(uint256 oldCooldown, uint256 newCooldown);
    event ContractPaused(address indexed account);
    event ContractUnpaused(address indexed account);
    event BatchOpened(uint256 batchId);
    event BatchClosed(uint256 batchId);
    event UserDataSubmitted(address indexed provider, uint256 batchId);
    event DecryptionRequested(uint256 indexed requestId, uint256 batchId);
    event DecryptionCompleted(uint256 indexed requestId, uint256 batchId, uint256 premium);

    error NotOwner();
    error NotProvider();
    error Paused();
    error CooldownActive();
    error BatchNotOpen();
    error BatchAlreadyOpen();
    error InvalidBatch();
    error ReplayAttempt();
    error StateMismatch();
    error InvalidProof();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier checkSubmissionCooldown() {
        if (block.timestamp < lastSubmissionTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        _;
    }

    modifier checkDecryptionCooldown() {
        if (block.timestamp < lastDecryptionRequestTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        _;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        address previousOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(previousOwner, newOwner);
    }

    function addProvider(address provider) external onlyOwner {
        if (!isProvider[provider]) {
            isProvider[provider] = true;
            emit ProviderAdded(provider);
        }
    }

    function removeProvider(address provider) external onlyOwner {
        if (isProvider[provider]) {
            isProvider[provider] = false;
            emit ProviderRemoved(provider);
        }
    }

    function setCooldownSeconds(uint256 newCooldown) external onlyOwner {
        uint256 oldCooldown = cooldownSeconds;
        cooldownSeconds = newCooldown;
        emit CooldownSecondsSet(oldCooldown, newCooldown);
    }

    function pause() external onlyOwner whenNotPaused {
        paused = true;
        emit ContractPaused(msg.sender);
    }

    function unpause() external onlyOwner {
        if (!paused) revert Paused(); // Already unpaused
        paused = false;
        emit ContractUnpaused(msg.sender);
    }

    function openBatch() external onlyOwner whenNotPaused {
        if (batchOpen) revert BatchAlreadyOpen();
        currentBatchId++;
        batchOpen = true;
        emit BatchOpened(currentBatchId);
    }

    function closeBatch() external onlyOwner whenNotPaused {
        if (!batchOpen) revert BatchNotOpen();
        batchOpen = false;
        emit BatchClosed(currentBatchId);
    }

    function submitEncryptedData(
        euint32 _drivingScore,
        euint32 _healthMetric,
        euint32 _age
    ) external onlyProvider whenNotPaused checkSubmissionCooldown {
        if (!batchOpen) revert BatchNotOpen();
        _initIfNeeded(_drivingScore);
        _initIfNeeded(_healthMetric);
        _initIfNeeded(_age);

        encryptedData[currentBatchId] = EncryptedUserData(_drivingScore, _healthMetric, _age);
        lastSubmissionTime[msg.sender] = block.timestamp;
        emit UserDataSubmitted(msg.sender, currentBatchId);
    }

    function requestPremiumCalculation(uint256 batchId) external onlyProvider whenNotPaused checkDecryptionCooldown {
        if (batchId == 0 || batchId > currentBatchId) revert InvalidBatch();
        if (!_isBatchDataPresent(batchId)) revert InvalidBatch();

        EncryptedUserData memory data = encryptedData[batchId];

        // 1. Prepare Ciphertexts for final result
        // Calculate base premium: (100 - drivingScore) * 10 + (100 - healthMetric) * 5 + age * 2
        // Max score is 100, so (100 - score) gives a "risk" factor.
        euint32 memory basePremium = data.drivingScore.rsub(FHE.asEuint32(100))
            .mul(FHE.asEuint32(10))
            .add(
                data.healthMetric.rsub(FHE.asEuint32(100)).mul(FHE.asEuint32(5))
            )
            .add(data.age.mul(FHE.asEuint32(2)));

        // Apply a discount if both scores are high (e.g., > 80)
        ebool memory isHighDrivingScore = data.drivingScore.gt(FHE.asEuint32(80));
        ebool memory isHighHealthMetric = data.healthMetric.gt(FHE.asEuint32(80));
        ebool memory isEligibleForDiscount = isHighDrivingScore.and(isHighHealthMetric);
        euint32 memory discount = FHE.asEuint32(0);
        if (isEligibleForDiscount.isInitialized()) { // Check if the boolean is initialized
             discount = FHE.select(FHE.asEuint32(50), FHE.asEuint32(0), isEligibleForDiscount);
        }
        
        euint32 memory finalPremium = basePremium.sub(discount);

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = finalPremium.toBytes32();

        // 2. Compute State Hash
        bytes32 stateHash = _hashCiphertexts(cts);

        // 3. Request Decryption
        uint256 requestId = FHE.requestDecryption(cts, this.myCallback.selector);

        // 4. Store Context
        decryptionContexts[requestId] = DecryptionContext({ batchId: batchId, stateHash: stateHash, processed: false });
        lastDecryptionRequestTime[msg.sender] = block.timestamp;
        emit DecryptionRequested(requestId, batchId);
    }

    function myCallback(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        // a. Replay Guard
        if (decryptionContexts[requestId].processed) revert ReplayAttempt();

        // b. State Verification
        // Rebuild cts array in the exact same order as in requestPremiumCalculation
        // The original cts array had 1 element: the finalPremium ciphertext.
        // We need to reconstruct this ciphertext from the contract's current state.
        uint256 batchId = decryptionContexts[requestId].batchId;
        if (batchId == 0 || batchId > currentBatchId || !_isBatchDataPresent(batchId)) revert InvalidBatch();

        EncryptedUserData memory data = encryptedData[batchId];
        euint32 memory basePremium = data.drivingScore.rsub(FHE.asEuint32(100))
            .mul(FHE.asEuint32(10))
            .add(
                data.healthMetric.rsub(FHE.asEuint32(100)).mul(FHE.asEuint32(5))
            )
            .add(data.age.mul(FHE.asEuint32(2)));

        ebool memory isHighDrivingScore = data.drivingScore.gt(FHE.asEuint32(80));
        ebool memory isHighHealthMetric = data.healthMetric.gt(FHE.asEuint32(80));
        ebool memory isEligibleForDiscount = isHighDrivingScore.and(isHighHealthMetric);
        euint32 memory discount = FHE.asEuint32(0);
        if (isEligibleForDiscount.isInitialized()) {
             discount = FHE.select(FHE.asEuint32(50), FHE.asEuint32(0), isEligibleForDiscount);
        }
        
        euint32 memory finalPremium = basePremium.sub(discount);
        
        bytes32[] memory currentCts = new bytes32[](1);
        currentCts[0] = finalPremium.toBytes32();

        bytes32 currentHash = _hashCiphertexts(currentCts);
        if (currentHash != decryptionContexts[requestId].stateHash) {
            revert StateMismatch();
        }
        // @dev State hash verification ensures that the contract's state relevant to the decryption
        // request has not changed since the request was made. This prevents scenarios where
        // the underlying data is altered, but an old decryption request is still processed.

        // c. Proof Verification
        if (!FHE.checkSignatures(requestId, cleartexts, proof)) {
            revert InvalidProof();
        }

        // d. Decode & Finalize
        // The cleartexts array should contain one element, corresponding to finalPremium
        uint256 premium = abi.decode(cleartexts, (uint256));
        decryptionContexts[requestId].processed = true;
        emit DecryptionCompleted(requestId, batchId, premium);
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 x) internal {
        if (!x.isInitialized()) {
            x.init();
        }
    }

    function _initIfNeeded(ebool x) internal {
        if (!x.isInitialized()) {
            x.init();
        }
    }

    function _isBatchDataPresent(uint256 batchId) internal view returns (bool) {
        // Check if the drivingScore is initialized as a proxy for the whole struct
        return encryptedData[batchId].drivingScore.isInitialized();
    }
}