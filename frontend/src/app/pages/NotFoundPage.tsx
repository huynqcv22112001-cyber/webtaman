import { Link } from 'react-router-dom';
import { Container, EmptyState } from '@/shared/components';
import styles from './NotFoundPage.module.css';

export function NotFoundPage() {
  return (
    <Container size="narrow" className={styles.page}>
      <EmptyState
        title="404 · Không tìm thấy trang"
        description="Trang bạn đang tìm không tồn tại hoặc đường dẫn đã thay đổi. Bạn có thể quay về trang chủ Tâm An hoặc chuyển thẳng sang trang tra cứu đơn hàng."
        action={
          <div className={styles.actions}>
            <Link to="/" className={styles.primaryLink}>
              Về trang chủ
            </Link>
            <Link to="/tra-cuu-don" className={styles.secondaryLink}>
              Tra cứu đơn hàng
            </Link>
          </div>
        }
      />
    </Container>
  );
}
