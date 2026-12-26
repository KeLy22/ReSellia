import { Link } from 'react-router-dom';
import './Legal.css';

export default function Privacy() {
  return (
    <main className="legal-page">
      <section className="legal-card">
        <h1>Privacy Policy</h1>
        <p>
          ReSellia protects your personal data and transaction history. We use your information only for account
          security, verification, and order processing.
        </p>
        <ul>
          <li>We do not sell your personal information to third parties.</li>
          <li>Payment and identity data are stored securely.</li>
          <li>You may request account data updates or deletion through support.</li>
        </ul>
        <Link to="/" className="legal-back">Back to Home</Link>
      </section>
    </main>
  );
}
