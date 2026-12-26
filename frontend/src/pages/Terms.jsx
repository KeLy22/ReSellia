import { Link } from 'react-router-dom';
import './Legal.css';

export default function Terms() {
  return (
    <main className="legal-page">
      <section className="legal-card">
        <h1>Terms & Conditions</h1>
        <p>
          By using ReSellia, you agree to list authentic jewelry, follow fair pricing practices, and complete
          transactions through our escrow process.
        </p>
        <ul>
          <li>All jewelry listings must be authentic and accurately described.</li>
          <li>Buyers and sellers must use platform payment channels.</li>
          <li>Disputes are handled through ReSellia support review.</li>
        </ul>
        <Link to="/" className="legal-back">Back to Home</Link>
      </section>
    </main>
  );
}
