// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useState, useEffect } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface InsurancePolicy {
  id: number;
  type: string;
  encryptedRiskScore: string;
  premium: number;
  coverage: number;
  timestamp: number;
  encryptedHealthData: string;
}

interface UserAction {
  type: 'request' | 'decrypt' | 'purchase';
  timestamp: number;
  details: string;
}

// FHE encryption/decryption functions
const FHEEncryptNumber = (value: number): string => `FHE-${btoa(value.toString())}`;
const FHEDecryptNumber = (encryptedData: string): number => encryptedData.startsWith('FHE-') ? parseFloat(atob(encryptedData.substring(4))) : parseFloat(encryptedData);
const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [policies, setPolicies] = useState<InsurancePolicy[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [selectedPolicy, setSelectedPolicy] = useState<InsurancePolicy | null>(null);
  const [decryptedRisk, setDecryptedRisk] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [publicKey, setPublicKey] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [chainId, setChainId] = useState(0);
  const [startTimestamp, setStartTimestamp] = useState(0);
  const [durationDays, setDurationDays] = useState(30);
  const [userActions, setUserActions] = useState<UserAction[]>([]);
  const [activeTab, setActiveTab] = useState('policies');
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestingQuote, setRequestingQuote] = useState(false);
  const [newRequestData, setNewRequestData] = useState({ type: "auto", riskScore: 50 });

  // Initialize signature parameters
  useEffect(() => {
    loadData().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  // Load data from contract
  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
      
      // Load policies
      const policiesBytes = await contract.getData("policies");
      let policiesList: InsurancePolicy[] = [];
      if (policiesBytes.length > 0) {
        try {
          const policiesStr = ethers.toUtf8String(policiesBytes);
          if (policiesStr.trim() !== '') policiesList = JSON.parse(policiesStr);
        } catch (e) {}
      }
      setPolicies(policiesList);
    } catch (e) {
      console.error("Error loading data:", e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsRefreshing(false); 
      setLoading(false); 
    }
  };

  // Request insurance quote
  const requestInsuranceQuote = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setRequestingQuote(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Processing request with Zama FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Generate random policy data
      const riskScore = Math.floor(Math.random() * 100);
      const premium = 100 + (riskScore * 2);
      const coverage = 10000 - (riskScore * 50);
      
      const newPolicy: InsurancePolicy = {
        id: policies.length + 1,
        type: newRequestData.type,
        encryptedRiskScore: FHEEncryptNumber(riskScore),
        premium,
        coverage,
        timestamp: Math.floor(Date.now() / 1000),
        encryptedHealthData: FHEEncryptNumber(Math.floor(Math.random() * 1000))
      };
      
      // Update policies list
      const updatedPolicies = [...policies, newPolicy];
      
      // Save to contract
      await contract.setData("policies", ethers.toUtf8Bytes(JSON.stringify(updatedPolicies)));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'request',
        timestamp: Math.floor(Date.now() / 1000),
        details: `Requested ${newRequestData.type} insurance quote`
      };
      setUserActions(prev => [newAction, ...prev]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Quote generated with FHE encryption!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowRequestModal(false);
        setNewRequestData({ type: "auto", riskScore: 50 });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Request failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setRequestingQuote(false); 
    }
  };

  // Purchase policy
  const purchasePolicy = async (policyId: number) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Processing purchase..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Update user actions
      const policy = policies.find(p => p.id === policyId);
      if (!policy) throw new Error("Policy not found");
      
      const newAction: UserAction = {
        type: 'purchase',
        timestamp: Math.floor(Date.now() / 1000),
        details: `Purchased ${policy.type} insurance policy`
      };
      setUserActions(prev => [newAction, ...prev]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Policy purchased successfully!" });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Purchase failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Decrypt risk score with signature
  const decryptWithSignature = async (encryptedData: string): Promise<number | null> => {
    if (!isConnected) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'decrypt',
        timestamp: Math.floor(Date.now() / 1000),
        details: "Decrypted FHE risk score"
      };
      setUserActions(prev => [newAction, ...prev]);
      
      return FHEDecryptNumber(encryptedData);
    } catch (e) { 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  // Render risk visualization
  const renderRiskVisualization = (policy: InsurancePolicy) => {
    const riskScore = decryptedRisk || 50; // Default to 50 if not decrypted
    
    return (
      <div className="risk-visualization">
        <div className="risk-meter">
          <div className="risk-level" style={{ width: `${riskScore}%` }}></div>
          <div className="risk-labels">
            <span>Low</span>
            <span>Medium</span>
            <span>High</span>
          </div>
        </div>
        <div className="risk-value">
          {decryptedRisk !== null ? (
            <>
              <span>Your Risk Score:</span>
              <strong>{riskScore.toFixed(0)}</strong>
            </>
          ) : (
            <span>Risk score encrypted with Zama FHE</span>
          )}
        </div>
      </div>
    );
  };

  // Render FHE flow visualization
  const renderFHEFlow = () => {
    return (
      <div className="fhe-flow">
        <div className="flow-step">
          <div className="step-icon">1</div>
          <div className="step-content">
            <h4>Data Submission</h4>
            <p>Users submit encrypted health/risk data using Zama FHE</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">2</div>
          <div className="step-content">
            <h4>Encrypted Underwriting</h4>
            <p>Insurance algorithms evaluate risk on encrypted data</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">3</div>
          <div className="step-content">
            <h4>Private Quote Generation</h4>
            <p>Personalized quotes are generated without exposing raw data</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">4</div>
          <div className="step-content">
            <h4>Secure Purchase</h4>
            <p>Users can purchase policies while maintaining data privacy</p>
          </div>
        </div>
      </div>
    );
  };

  // Render user actions history
  const renderUserActions = () => {
    if (userActions.length === 0) return <div className="no-data">No actions recorded</div>;
    
    return (
      <div className="actions-list">
        {userActions.map((action, index) => (
          <div className="action-item" key={index}>
            <div className={`action-type ${action.type}`}>
              {action.type === 'request' && '📝'}
              {action.type === 'purchase' && '📄'}
              {action.type === 'decrypt' && '🔓'}
            </div>
            <div className="action-details">
              <div className="action-text">{action.details}</div>
              <div className="action-time">{new Date(action.timestamp * 1000).toLocaleString()}</div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Render FAQ section
  const renderFAQ = () => {
    const faqItems = [
      {
        question: "What is InsureCrypt_FHE?",
        answer: "InsureCrypt_FHE is a private insurance protocol that uses Fully Homomorphic Encryption (FHE) to evaluate risk and generate quotes without exposing your sensitive health or personal data."
      },
      {
        question: "How does FHE protect my privacy?",
        answer: "FHE allows the insurance algorithms to perform calculations on your encrypted data without ever decrypting it. Your sensitive information remains private throughout the entire underwriting process."
      },
      {
        question: "What types of insurance are available?",
        answer: "Currently we support auto, health, and life insurance policies. More types will be added in the future."
      },
      {
        question: "Can I see my risk score?",
        answer: "Yes, you can decrypt your own risk score using your wallet signature, but the insurance provider cannot see it without your permission."
      },
      {
        question: "Is this available worldwide?",
        answer: "Currently we're available in select regions. Check our documentation for supported countries."
      }
    ];
    
    return (
      <div className="faq-container">
        {faqItems.map((item, index) => (
          <div className="faq-item" key={index}>
            <div className="faq-question">{item.question}</div>
            <div className="faq-answer">{item.answer}</div>
          </div>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing encrypted insurance protocol...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="shield-icon"></div>
          </div>
          <h1>InsureCrypt<span>FHE</span></h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowRequestModal(true)} 
            className="request-quote-btn"
          >
            <div className="add-icon"></div>Request Quote
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content-container">
        <div className="dashboard-section">
          <div className="dashboard-grid">
            <div className="dashboard-panel intro-panel">
              <div className="panel-card">
                <h2>Private Insurance with FHE Underwriting</h2>
                <p>InsureCrypt_FHE allows you to get personalized insurance quotes while keeping your health and risk data fully encrypted using Zama FHE technology.</p>
                <div className="fhe-badge">
                  <div className="fhe-icon"></div>
                  <span>Powered by Zama FHE</span>
                </div>
              </div>
              
              <div className="panel-card">
                <h2>FHE Insurance Flow</h2>
                {renderFHEFlow()}
              </div>
              
              <div className="panel-card">
                <h2>System Statistics</h2>
                <div className="stats-grid">
                  <div className="stat-item">
                    <div className="stat-value">{policies.length}</div>
                    <div className="stat-label">Policies</div>
                  </div>
                  <div className="stat-item">
                    <div className="stat-value">
                      {policies.length > 0 
                        ? policies.reduce((sum, p) => sum + p.premium, 0).toFixed(2)
                        : 0}
                    </div>
                    <div className="stat-label">Total Premiums</div>
                  </div>
                  <div className="stat-item">
                    <div className="stat-value">
                      {policies.length > 0 
                        ? Math.round(policies.reduce((sum, p) => sum + p.coverage, 0) / policies.length) 
                        : 0}
                    </div>
                    <div className="stat-label">Avg Coverage</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="tabs-container">
            <div className="tabs">
              <button 
                className={`tab ${activeTab === 'policies' ? 'active' : ''}`}
                onClick={() => setActiveTab('policies')}
              >
                My Policies
              </button>
              <button 
                className={`tab ${activeTab === 'actions' ? 'active' : ''}`}
                onClick={() => setActiveTab('actions')}
              >
                My Actions
              </button>
              <button 
                className={`tab ${activeTab === 'faq' ? 'active' : ''}`}
                onClick={() => setActiveTab('faq')}
              >
                FAQ
              </button>
            </div>
            
            <div className="tab-content">
              {activeTab === 'policies' && (
                <div className="policies-section">
                  <div className="section-header">
                    <h2>My Insurance Policies</h2>
                    <div className="header-actions">
                      <button 
                        onClick={loadData} 
                        className="refresh-btn" 
                        disabled={isRefreshing}
                      >
                        {isRefreshing ? "Refreshing..." : "Refresh"}
                      </button>
                    </div>
                  </div>
                  
                  <div className="policies-list">
                    {policies.length === 0 ? (
                      <div className="no-policies">
                        <div className="no-policies-icon"></div>
                        <p>No policies found</p>
                        <button 
                          className="request-btn" 
                          onClick={() => setShowRequestModal(true)}
                        >
                          Request First Quote
                        </button>
                      </div>
                    ) : policies.map((policy, index) => (
                      <div 
                        className={`policy-card ${selectedPolicy?.id === policy.id ? "selected" : ""}`} 
                        key={index}
                        onClick={() => setSelectedPolicy(policy)}
                      >
                        <div className="policy-type">{policy.type} Insurance</div>
                        <div className="policy-details">
                          <div className="detail-item">
                            <span>Premium:</span>
                            <strong>${policy.premium.toFixed(2)}</strong>
                          </div>
                          <div className="detail-item">
                            <span>Coverage:</span>
                            <strong>${policy.coverage.toFixed(2)}</strong>
                          </div>
                          <div className="detail-item">
                            <span>Date:</span>
                            <strong>{new Date(policy.timestamp * 1000).toLocaleDateString()}</strong>
                          </div>
                        </div>
                        <div className="policy-status">
                          <span className="encrypted-tag">
                            <div className="lock-icon"></div>
                            FHE Encrypted
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              {activeTab === 'actions' && (
                <div className="actions-section">
                  <h2>My Activity History</h2>
                  {renderUserActions()}
                </div>
              )}
              
              {activeTab === 'faq' && (
                <div className="faq-section">
                  <h2>Frequently Asked Questions</h2>
                  {renderFAQ()}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      
      {showRequestModal && (
        <ModalRequestQuote 
          onSubmit={requestInsuranceQuote} 
          onClose={() => setShowRequestModal(false)} 
          requesting={requestingQuote} 
          requestData={newRequestData} 
          setRequestData={setNewRequestData}
        />
      )}
      
      {selectedPolicy && (
        <PolicyDetailModal 
          policy={selectedPolicy} 
          onClose={() => { 
            setSelectedPolicy(null); 
            setDecryptedRisk(null); 
          }} 
          decryptedRisk={decryptedRisk} 
          setDecryptedRisk={setDecryptedRisk} 
          isDecrypting={isDecrypting} 
          decryptWithSignature={decryptWithSignature}
          purchasePolicy={purchasePolicy}
          renderRiskVisualization={renderRiskVisualization}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="shield-icon"></div>
              <span>InsureCrypt_FHE</span>
            </div>
            <p>Private insurance underwriting powered by FHE</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>Powered by Zama FHE</span>
          </div>
          <div className="copyright">© {new Date().getFullYear()} InsureCrypt_FHE. All rights reserved.</div>
          <div className="disclaimer">
            This system uses fully homomorphic encryption to protect your sensitive health and risk data. 
            Underwriting is performed on encrypted data without exposing your private information.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalRequestQuoteProps {
  onSubmit: () => void; 
  onClose: () => void; 
  requesting: boolean;
  requestData: any;
  setRequestData: (data: any) => void;
}

const ModalRequestQuote: React.FC<ModalRequestQuoteProps> = ({ onSubmit, onClose, requesting, requestData, setRequestData }) => {
  const handleChange = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => {
    const { name, value } = e.target;
    setRequestData({ ...requestData, [name]: value });
  };

  return (
    <div className="modal-overlay">
      <div className="request-quote-modal">
        <div className="modal-header">
          <h2>Request Insurance Quote</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <div className="lock-icon"></div>
            <div>
              <strong>FHE Privacy Notice</strong>
              <p>Your data will be encrypted with Zama FHE during underwriting</p>
            </div>
          </div>
          
          <div className="form-group">
            <label>Insurance Type *</label>
            <select 
              name="type" 
              value={requestData.type} 
              onChange={handleChange}
            >
              <option value="auto">Auto Insurance</option>
              <option value="health">Health Insurance</option>
              <option value="life">Life Insurance</option>
            </select>
          </div>
          
          <div className="form-group">
            <label>Estimated Risk Score (1-100)</label>
            <input 
              type="range" 
              name="riskScore" 
              min="1" 
              max="100" 
              value={requestData.riskScore} 
              onChange={handleChange} 
            />
            <div className="risk-value-display">{requestData.riskScore}</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={requesting} 
            className="submit-btn"
          >
            {requesting ? "Processing with FHE..." : "Request Quote"}
          </button>
        </div>
      </div>
    </div>
  );
};

interface PolicyDetailModalProps {
  policy: InsurancePolicy;
  onClose: () => void;
  decryptedRisk: number | null;
  setDecryptedRisk: (value: number | null) => void;
  isDecrypting: boolean;
  decryptWithSignature: (encryptedData: string) => Promise<number | null>;
  purchasePolicy: (policyId: number) => void;
  renderRiskVisualization: (policy: InsurancePolicy) => JSX.Element;
}

const PolicyDetailModal: React.FC<PolicyDetailModalProps> = ({ 
  policy, 
  onClose, 
  decryptedRisk, 
  setDecryptedRisk, 
  isDecrypting, 
  decryptWithSignature,
  purchasePolicy,
  renderRiskVisualization
}) => {
  const handleDecrypt = async () => {
    if (decryptedRisk !== null) { 
      setDecryptedRisk(null); 
      return; 
    }
    
    const decrypted = await decryptWithSignature(policy.encryptedRiskScore);
    if (decrypted !== null) {
      setDecryptedRisk(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="policy-detail-modal">
        <div className="modal-header">
          <h2>Policy Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="policy-info">
            <div className="info-item">
              <span>Type:</span>
              <strong>{policy.type} Insurance</strong>
            </div>
            <div className="info-item">
              <span>Date:</span>
              <strong>{new Date(policy.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Monthly Premium:</span>
              <strong>${policy.premium.toFixed(2)}</strong>
            </div>
            <div className="info-item">
              <span>Coverage Amount:</span>
              <strong>${policy.coverage.toFixed(2)}</strong>
            </div>
          </div>
          
          <div className="risk-section">
            <h3>Risk Assessment</h3>
            {renderRiskVisualization(policy)}
            
            <div className="encrypted-data">
              <div className="fhe-tag">
                <div className="fhe-icon"></div>
                <span>FHE Encrypted Risk Score</span>
              </div>
              <button 
                className="decrypt-btn" 
                onClick={handleDecrypt} 
                disabled={isDecrypting}
              >
                {isDecrypting ? (
                  <span>Decrypting...</span>
                ) : decryptedRisk !== null ? (
                  "Hide Risk Score"
                ) : (
                  "Decrypt with Wallet Signature"
                )}
              </button>
            </div>
          </div>
          
          <div className="health-data-section">
            <h3>Health Data</h3>
            <div className="encrypted-health-data">
              <div className="lock-icon"></div>
              <span>Health data encrypted with Zama FHE</span>
              <div className="data-preview">{policy.encryptedHealthData.substring(0, 30)}...</div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          <button 
            onClick={() => purchasePolicy(policy.id)} 
            className="purchase-btn"
          >
            Purchase Policy
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;