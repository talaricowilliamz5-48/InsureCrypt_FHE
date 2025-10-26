# InsureCrypt_FHE: Privacy-First Insurance & Underwriting Protocol

InsureCrypt_FHE is a pioneering protocol designed for the insurance industry, enabling users to submit encrypted personal data, such as driving records and health information, to receive personalized insurance quotes. This innovative project harnesses **Zama's Fully Homomorphic Encryption technology** to ensure that sensitive data remains confidential while allowing insurance companies to evaluate risk accurately without ever accessing the raw data.

## The Problem at Hand

In today’s digital age, individuals are often required to share sensitive personal information to receive tailored insurance products. This can lead to privacy concerns and data vulnerabilities, as users might hesitate to provide their data for fear of exposure. At the same time, insurance companies need accurate personal information to provide fair and accurate pricing. The gap between privacy and necessary data utilization presents a significant challenge in the insurance sector.

## The FHE Solution

Fully Homomorphic Encryption (FHE) offers a groundbreaking solution to this challenge. By using Zama's open-source libraries such as **Concrete** and **TFHE-rs**, InsureCrypt_FHE allows insurance companies to run actuarial models and generate personalized quotes from encrypted data. This means that users can share their risk data without revealing the underlying sensitive information, effectively utilizing risk assessment and pricing models while protecting their privacy. 

Using FHE, our protocol ensures that data remains confidential throughout the entire insurance process, fostering trust between users and insurance providers.

## Core Features

- **Encrypted User Data Submission**: Users can securely submit encrypted personal data to the platform.
- **Risk Assessment with FHE**: Insurance companies can perform calculations and risk evaluations on encrypted data, maintaining confidentiality.
- **Dynamic Quote Generation**: Personalized insurance quotes are generated based on the encrypted risk data submitted, ensuring accurate pricing without compromising user privacy.
- **User-Friendly Interface**: The platform simplifies the process for users to browse insurance products and receive quotes seamlessly.

## Technology Stack

- **Zama FHE SDK**: Core component for confidential computing and data encryption.
- **Node.js**: Runtime environment for the backend service.
- **Hardhat**: Development environment for Ethereum-based applications.
- **Solidity**: Smart contract programming language.
- **React**: Frontend library for building user interfaces.

## Directory Structure

Here’s an overview of the project’s directory structure:

```
/InsureCrypt_FHE
│
├── contracts
│   └── InsureCrypt_FHE.sol
├── src
│   ├── index.js
│   └── App.js
├── test
│   └── InsureCrypt.test.js
└── package.json
```

## Installation Guide

To set up InsureCrypt_FHE on your local machine:

1. Ensure you have **Node.js** installed. 
2. Navigate to the project directory in your terminal.
3. Run the following command to install the necessary dependencies, including Zama FHE libraries:
   ```bash
   npm install
   ```
4. After installation, you are ready to compile and run the project.

## Build & Run Guide

Once the installation is complete, you can follow these steps to build and run the project:

1. **Compile the Smart Contracts**:
   ```bash
   npx hardhat compile
   ```

2. **Run Tests**:
   ```bash
   npx hardhat test
   ```

3. **Deploy the Smart Contracts**:
   ```bash
   npx hardhat run scripts/deploy.js
   ```

4. **Start the Application**:
   ```bash
   npm start
   ```

## Code Example

Here's a simple code snippet demonstrating how to use InsureCrypt_FHE to submit encrypted data and obtain a quote:

```javascript
const { encryptData, generateQuote } = require('./fheFunctions');

const userData = {
    drivingRecord: 'excellent',
    healthData: 'no chronic conditions'
};

// Encrypt User Data
const encryptedData = encryptData(userData);

// Request Quote
generateQuote(encryptedData)
    .then(quote => {
        console.log(`Your personalized insurance quote is: ${quote}`);
    })
    .catch(error => {
        console.error('Error generating quote:', error);
    });
```

## Acknowledgements

### Powered by Zama

We would like to extend our heartfelt thanks to the Zama team for their groundbreaking work and the open-source tools that make confidential blockchain applications possible. Your pioneering efforts in FHE technology are helping us build a more secure and private future for the insurance industry.

---

InsureCrypt_FHE is committed to revolutionizing the insurance sector by prioritizing user privacy while still providing essential services. Join us in our mission to reshape how personal data is handled in the insurance world!
