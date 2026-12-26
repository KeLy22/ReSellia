import SellerAppealPanel from './SellerAppealPanel';
import NotificationCenter from '../components/NotificationCenter';

export default function SellerAppealPage() {
  return (
    <main style={{ minHeight: '100vh', background: '#090c11', padding: '1px 20px 40px' }}>
      {(sessionStorage.getItem('resellia_seller_appeal_token') || localStorage.getItem('resellia_token')) && (
        <div style={{ maxWidth: '780px', margin: '24px auto 0', display: 'flex', justifyContent: 'flex-end' }}>
          <NotificationCenter />
        </div>
      )}
      <SellerAppealPanel standalone />
    </main>
  );
}
