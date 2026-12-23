import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Container, EmptyState } from '@/shared/components';
import { fetchProducts } from '../api/catalogApi';
import styles from './ProductDetailPage.module.css';

// The public catalogue maps the ID on a printed label to the current product slug.
export function ProductQrPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState<'loading' | 'missing' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    fetchProducts(undefined, controller.signal)
      .then(({ items }) => {
        if (controller.signal.aborted) return;
        const match = items.find((item) => item.id === productId);
        if (!match?.slug || match.saleStatus === 'Discontinued') {
          setStatus('missing');
          return;
        }
        void navigate(`/san-pham/${encodeURIComponent(match.slug)}`, { replace: true });
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, [productId, navigate, attempt]);

  return (
    <Container className={styles.page}>
      {status === 'loading' ? (
        <Alert tone="info">Đang mở trang sản phẩm…</Alert>
      ) : status === 'missing' ? (
        <EmptyState
          title="Sản phẩm không còn hiển thị"
          description="Bạn có thể xem những sản phẩm khác tại cửa hàng Tâm An."
          action={<Link className={styles.inlineLink} to="/san-pham">Xem các sản phẩm khác</Link>}
        />
      ) : (
        <EmptyState
          title="Chưa thể mở trang sản phẩm"
          description="Vui lòng kiểm tra kết nối và thử lại."
          action={<Button onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>}
        />
      )}
    </Container>
  );
}
