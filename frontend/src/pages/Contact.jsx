import { Link } from 'react-router-dom';
import './Legal.css';

export default function Contact() {
  return (
    <main className="legal-page">
      <section className="legal-card contact-card">
        <div className="contact-header">
        </div>

        <div className="contact-panel contact-info-panel">
          <h2>Contact Info</h2>
          <div className="contact-item">
            <span className="contact-icon">☎</span>
            <div>
              <strong>Hotline</strong>
              <p>09610016778</p>
            </div>
          </div>
          <div className="contact-item">
            <span className="contact-icon">◔</span>
            <div>
              <strong>Whatsapp</strong>
              <p>01997-472434</p>
            </div>
          </div>
          <div className="contact-item contact-address">
            <span className="contact-icon">⌖</span>
            <div>
              <strong>Address</strong>
              <p>D/15-1, Road-36, Block-D,</p>
              <p>Section-10, Taltola, Sylhet</p>
              <p>1216</p>
            </div>
          </div>

          <div className="social-row" aria-label="Social links">
            <a href="https://www.linkedin.com" aria-label="LinkedIn" target="_blank" rel="noreferrer">
              <LinkedInIcon />
            </a>
            <a href="https://www.facebook.com" aria-label="Facebook" target="_blank" rel="noreferrer">
              <FacebookIcon />
            </a>
            <a href="https://www.instagram.com" aria-label="Instagram" target="_blank" rel="noreferrer">
              <InstagramIcon />
            </a>
            <a href="https://x.com" aria-label="Twitter/X" target="_blank" rel="noreferrer">
              <XIcon />
            </a>
          </div>
        </div>

        <Link to="/" className="legal-back">Back to Home</Link>
      </section>
    </main>
  );
}

function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6.94 6.5A1.94 1.94 0 1 1 3 6.5a1.94 1.94 0 0 1 3.94 0ZM3.4 8.75h3.08V21H3.4V8.75Zm5.15 0h2.95v1.68h.04c.41-.77 1.42-1.58 2.92-1.58 3.12 0 3.7 2.05 3.7 4.71V21h-3.08v-5.39c0-1.29-.02-2.95-1.8-2.95-1.8 0-2.08 1.4-2.08 2.86V21H8.55V8.75Z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.5c0-.9.2-1.5 1.6-1.5h1.7V4.1c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.8H8v3.2h2.7V22h2.8Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M7.2 2h9.6A5.2 5.2 0 0 1 22 7.2v9.6A5.2 5.2 0 0 1 16.8 22H7.2A5.2 5.2 0 0 1 2 16.8V7.2A5.2 5.2 0 0 1 7.2 2Zm0 2A3.2 3.2 0 0 0 4 7.2v9.6A3.2 3.2 0 0 0 7.2 20h9.6a3.2 3.2 0 0 0 3.2-3.2V7.2A3.2 3.2 0 0 0 16.8 4H7.2Zm10.3 1.6a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2ZM12 7.2a4.8 4.8 0 1 1 0 9.6 4.8 4.8 0 0 1 0-9.6Zm0 2A2.8 2.8 0 1 0 12 15a2.8 2.8 0 0 0 0-5.6Z" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M18.9 2H22l-6.8 7.8L23 22h-6.4l-5-6.3L6.1 22H3l7.4-8.5L1 2h6.6l4.5 5.7L18.9 2Zm-1.1 18h1.7L6.7 4H4.9l12.9 16Z" />
    </svg>
  );
}
