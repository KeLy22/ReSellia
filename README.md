# ReSellia – Secure Jewelry Resale Marketplace

ReSellia is a MERN-stack-based online marketplace designed for buying and selling pre-owned jewelry. It provides a platform where buyers can explore and purchase jewelry products, sellers can list and manage their products, and administrators can manage the overall marketplace.

## Key Features

### 1. User Authentication

- User registration and login.
- Email and password authentication.
- Email verification during account registration.
- Google, Facebook, and GitHub OAuth authentication.
- Secure password hashing using bcrypt.
- JWT-based authentication.
- Role-based access control.
- Secure account management.

### 2. Buyer Features

- Browse and search jewelry products.
- View product details, prices, and availability.
- Add products to wishlist and shopping cart.
- Checkout and place orders.
- Track orders and view order history.
- Submit product reviews and ratings.
- Receive notifications.

### 3. Seller Features

- Seller dashboard.
- Create, update, and delete product listings.
- Upload product images.
- Manage product information, prices, and availability.
- Manage customer orders.
- View seller notifications and reviews.
- Submit appeals against unfair or inappropriate customer reviews.
- Track review appeal status and admin decisions.

### 4. Admin Features

- Admin dashboard and analytics.
- Manage users, buyers, and sellers.
- Manage products and product listings.
- Manage product categories and catalog information.
- Manage orders and payments.
- Review and manage buyer and seller reports.
- Manage seller warnings and blocking.
- Monitor marketplace activities.
- Review and manage seller-submitted review appeals.
- Approve or reject review appeals based on investigation.

### 5. Additional Features

- Wishlist and shopping cart management.
- Cart expiration and product availability validation.
- Product review and rating system.
- NLP-based review sentiment analysis.
- Seller trust and warning system.
- Notifications for buyers and sellers.
- Marketplace statistics.

## Technologies Used

**Frontend**

- React.js
- Vite
- JavaScript
- HTML
- CSS

**Backend**

- Node.js
- Express.js

**Database**

- MongoDB
- Mongoose

**Machine Learning**

- Python
- Natural Language Processing (NLP)
- Sentiment Analysis

**Authentication & Security**

- JSON Web Token (JWT)
- bcrypt
- OAuth Authentication

## Project Architecture

ReSellia follows a client-server architecture with a separate machine learning service.

- **Frontend:** Provides the user interface for buyers, sellers, and administrators.
- **Backend:** Handles API requests, authentication, business logic, and database operations.
- **Database:** Stores user accounts, products, orders, reviews, payments, and other marketplace information.
- **ML Service:** Processes product reviews using NLP-based sentiment analysis.

## Security Features

- Password hashing using bcrypt.
- JWT-based authentication and protected routes.
- Role-based authorization.
- Email verification.
- Secure account access and authentication.

## Installation and Setup

### Prerequisites

- Node.js and npm
- Python 3
- MongoDB database
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/KeLy22/ReSellia.git
cd ReSellia
```

### 2. Backend Setup

Open a terminal in the project directory:

```bash
cd backend
npm install
```

Configure the required environment variables in the backend `.env` file.

### 3. Machine Learning Service Setup

Open a new terminal in the project directory:

```bash
cd ml_service
```

Create a Python virtual environment:

```bash
python -m venv venv
```

Activate the virtual environment on Windows:

```bash
venv\Scripts\activate
```

Install the required dependencies:

```bash
pip install -r requirements.txt
```

Run the ML service:

```bash
python app.py
```

### 4. Frontend Setup

Open another terminal in the project directory:

```bash
cd frontend
npm install
```

### 5. Run the Project

Run the backend, frontend, and machine learning service in separate terminals using their respective configurations.

## User Roles

- **Buyer:** Browses and purchases jewelry products.
- **Seller:** Lists and manages jewelry products.
- **Administrator:** Manages and monitors the marketplace.

A single account can have both Buyer and Seller roles.

## Team Members

This project was developed collaboratively by:

- **Jannatul Ferdues Kely**
- **Tanjina Akter**
- **Oli Ahmed**

## Project Purpose

The main purpose of ReSellia is to create a secure and user-friendly platform for the resale of jewelry. It connects buyers and sellers while providing administrative tools to maintain marketplace transparency, trust, and management.

---

**Project Name:** ReSellia – Secure Jewelry Resale Marketplace

**Project Type:** MERN Stack Web Application with Machine Learning Integration
