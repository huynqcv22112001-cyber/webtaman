import { Link, useLocation } from 'react-router-dom';
import { ArrowLeftIcon, Badge, Button, OrdersIcon } from '@/shared/components';
import styles from './ConsoleNotFoundPage.module.css';

export function ConsoleNotFoundPage() {
  const location = useLocation();

  return (
    <div className={styles.wrapper}>
      <section className={styles.card}>
        <Badge tone="warning" mono>
          ROUTE_NOT_FOUND
        </Badge>
        <p className={styles.code}>404</p>
        <h1 className={styles.title}>Không tìm thấy phân hệ quản trị</h1>
        <p className={styles.desc}>
          Đường dẫn <code className="mono">{location.pathname}</code> không tồn tại trong Tâm An
          Console. Vui lòng quay về bảng tổng quan hoặc danh sách đơn hàng.
        </p>
        <div className={styles.actions}>
          <Link to="/">
            <Button variant="primary" leftIcon={<ArrowLeftIcon size={15} />}>
              Về tổng quan
            </Button>
          </Link>
          <Link to="/don-hang">
            <Button variant="secondary" leftIcon={<OrdersIcon size={15} />}>
              Mở đơn hàng
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
