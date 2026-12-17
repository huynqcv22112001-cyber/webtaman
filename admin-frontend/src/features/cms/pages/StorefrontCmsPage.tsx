import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  adminApi,
  adminQueryKeys,
  ApiError,
  invalidateQueryKey,
} from '@/shared/api';
import {
  Alert,
  ArrowDownIcon,
  ArrowUpIcon,
  Badge,
  Button,
  ExternalLinkIcon,
  FilterTabs,
  FormField,
  PageHeader,
  Panel,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from '@/shared/components';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import type { StorefrontContentDocument } from '@/shared/types';
import { ImageFieldWithUpload } from '../components/ImageFieldWithUpload';
import { PREVIEW_STOREFRONT_CONTENT } from '../data/defaultCmsData';
import styles from '../styles/CmsAdmin.module.css';

const STOREFRONT_URL = (import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5173').replace(
  /\/+$/,
  '',
);

type CmsTabKey = 'home' | 'guide' | 'reviews' | 'showcase' | 'chrome';

function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const nextIdx = index + delta;
  if (nextIdx < 0 || nextIdx >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  copy.splice(nextIdx, 0, item);
  return copy;
}

export function StorefrontCmsPage() {
  const { status: authStatus } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';

  const [activeTab, setActiveTab] = useState<CmsTabKey>('home');
  const [doc, setDoc] = useState<StorefrontContentDocument>(PREVIEW_STOREFRONT_CONTENT);
  const [updatedAtUtc, setUpdatedAtUtc] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(!isPreviewAuth);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isUsingPreview, setIsUsingPreview] = useState<boolean>(isPreviewAuth);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    title: string;
    detail: string;
  } | null>(null);

  const loadContent = useCallback(async () => {
    if (isPreviewAuth) {
      setDoc(PREVIEW_STOREFRONT_CONTENT);
      setIsUsingPreview(true);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setFeedback(null);
    try {
      const res = await adminApi.getStorefrontContent();
      setDoc(res.content);
      setUpdatedAtUtc(res.updatedAtUtc);
      setIsUsingPreview(false);
    } catch (error: unknown) {
      setDoc(PREVIEW_STOREFRONT_CONTENT);
      setIsUsingPreview(true);
      setFeedback({
        tone: 'info',
        title: 'Đang hiển thị dữ liệu mẫu CMS',
        detail:
          error instanceof ApiError
            ? `API phản hồi HTTP ${error.status || 'OFFLINE'}. Đăng nhập để lưu thay đổi vào cơ sở dữ liệu.`
            : 'Chưa kết nối Store.Admin.Api.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [isPreviewAuth]);

  useEffect(() => {
    void loadContent();
  }, [loadContent]);

  async function handleSaveAll() {
    if (isUsingPreview) {
      setFeedback({
        tone: 'warning',
        title: 'Cần đăng nhập quản trị để lưu',
        detail: 'Hãy đăng nhập tại mục Đăng nhập quản trị để ghi thay đổi vào PostgreSQL.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const normalized: StorefrontContentDocument = {
        ...doc,
        home: {
          ...doc.home,
          usageGuideSection: {
            ...doc.home.usageGuideSection,
            steps: doc.home.usageGuideSection.steps.map((s, idx) => ({
              ...s,
              stepNumber: idx + 1,
            })),
          },
        },
      };
      const saved = await adminApi.updateStorefrontContent(normalized);
      setDoc(saved.content);
      setUpdatedAtUtc(saved.updatedAtUtc);
      invalidateQueryKey(adminQueryKeys.storefrontContent());
      setFeedback({
        tone: 'success',
        title: 'Đã lưu toàn bộ nội dung cửa hàng',
        detail: 'Trang chủ (:5173), trang Nổi bật (/san-pham), hướng dẫn và quy tắc quà tặng đã được đồng bộ ngay.',
      });
    } catch (error: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể lưu nội dung CMS',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối Store.Admin.Api.',
      });
    } finally {
      setIsSaving(false);
    }
  }

  const tabs = [
    { key: 'home' as const, label: 'Trang chủ & Quà tặng' },
    {
      key: 'guide' as const,
      label: 'Hướng dẫn trang chủ',
      count: doc.home.usageGuideSection.steps.length,
    },
    {
      key: 'reviews' as const,
      label: 'Đánh giá khách hàng',
      count: doc.home.reviewsSection.reviews.length,
    },
    {
      key: 'showcase' as const,
      label: 'Trang Nổi bật (/san-pham)',
      count: doc.showcase.featuredItems.length,
    },
    { key: 'chrome' as const, label: 'Header, Footer & Chi tiết SP' },
  ];

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="CMS Storefront · Store.Admin.Api"
        title="Quản trị nội dung trang chủ & cửa hàng"
        badge={
          <Badge tone={isUsingPreview ? 'warning' : 'success'} withDot>
            {isUsingPreview ? 'Chế độ xem khung' : 'Đồng bộ trực tiếp DB'}
          </Badge>
        }
        subtitle="Thêm và chỉnh sửa toàn bộ nội dung trên http://localhost:5173/: Banner, bảo hành, bộ lọc nhu cầu, quy tắc tặng bơm tay, các bước hướng dẫn, đánh giá khách hàng, trang /san-pham, header/footer và nhãn chi tiết sản phẩm."
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<RefreshIcon size={15} />}
              isLoading={isLoading}
              onClick={() => void loadContent()}
            >
              Tải lại
            </Button>
            <a href={STOREFRONT_URL} target="_blank" rel="noopener noreferrer">
              <Button variant="secondary" size="md" rightIcon={<ExternalLinkIcon size={14} />}>
                Xem trang chủ (:5173)
              </Button>
            </a>
            <Button
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={isLoading}
              onClick={() => void handleSaveAll()}
            >
              Lưu thay đổi
            </Button>
          </>
        }
      />

      {feedback && (
        <Alert
          tone={feedback.tone}
          title={feedback.title}
          description={feedback.detail}
          action={
            isUsingPreview ? (
              <Link to="/dang-nhap">
                <Button variant="secondary" size="sm">
                  Đăng nhập
                </Button>
              </Link>
            ) : undefined
          }
        />
      )}

      <FilterTabs
        items={tabs}
        activeKey={activeTab}
        onChange={setActiveTab}
        ariaLabel="Phân khu nội dung cửa hàng"
      />

      {/* TAB 1: HOME HERO, WARRANTY, SECTIONS, NEED CHIPS & GIFT RULE */}
      {activeTab === 'home' && (
        <div className={styles.stack}>
          <Panel title="1. Banner đầu trang (Hero)" subtitle="Ảnh nền, tiêu đề chính, mô tả và 2 nút kêu gọi hành động trên trang chủ.">
            <div className={styles.stack}>
              <div className={styles.formGrid2}>
                <FormField id="hero-eyebrow" label="Nhãn nhỏ trên tiêu đề (Eyebrow)">
                  <input
                    id="hero-eyebrow"
                    className="admin-input"
                    value={doc.home.hero.eyebrow}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: { ...prev.home, hero: { ...prev.home.hero, eyebrow: e.target.value } },
                      }))
                    }
                  />
                </FormField>
                <FormField id="hero-bg" label="Ảnh nền Hero">
                  <ImageFieldWithUpload
                    id="hero-bg"
                    folder="cms"
                    value={doc.home.hero.backgroundImageUrl}
                    isPreviewMode={isUsingPreview}
                    onChange={(url) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          hero: { ...prev.home.hero, backgroundImageUrl: url },
                        },
                      }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.formGrid2}>
                <FormField
                  id="hero-title-lines"
                  label="Tiêu đề H1 (mỗi dòng là 1 dòng ngắt trên banner)"
                >
                  <textarea
                    id="hero-title-lines"
                    className="admin-textarea"
                    rows={3}
                    value={doc.home.hero.titleLines.join('\n')}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          hero: { ...prev.home.hero, titleLines: e.target.value.split('\n') },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField
                  id="hero-lead-lines"
                  label="Đoạn mô tả dẫn (mỗi dòng 1 câu)"
                >
                  <textarea
                    id="hero-lead-lines"
                    className="admin-textarea"
                    rows={3}
                    value={doc.home.hero.leadLines.join('\n')}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          hero: { ...prev.home.hero, leadLines: e.target.value.split('\n') },
                        },
                      }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.formGrid2}>
                <FormField id="hero-cta1-label" label="Nút chính — Chữ hiển thị">
                  <input
                    id="hero-cta1-label"
                    className="admin-input"
                    value={doc.home.hero.primaryCtaLabel}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          hero: { ...prev.home.hero, primaryCtaLabel: e.target.value },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField id="hero-cta1-href" label="Nút chính — Liên kết (#tui-le, /san-pham...)">
                  <input
                    id="hero-cta1-href"
                    className="admin-input mono"
                    value={doc.home.hero.primaryCtaHref}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          hero: { ...prev.home.hero, primaryCtaHref: e.target.value },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField
                  id="hero-cta2-label"
                  label="Nút phụ — Chữ hiển thị"
                  hint="Dùng {count} để tự điền số lượng combo hiện có."
                >
                  <input
                    id="hero-cta2-label"
                    className="admin-input"
                    value={doc.home.hero.secondaryCtaLabel}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          hero: { ...prev.home.hero, secondaryCtaLabel: e.target.value },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField id="hero-cta2-href" label="Nút phụ — Liên kết">
                  <input
                    id="hero-cta2-href"
                    className="admin-input mono"
                    value={doc.home.hero.secondaryCtaHref}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          hero: { ...prev.home.hero, secondaryCtaHref: e.target.value },
                        },
                      }))
                    }
                  />
                </FormField>
              </div>
            </div>
          </Panel>

          <Panel title="2. Thanh cam kết bảo hành & Tiêu đề các mục sản phẩm">
            <div className={styles.stack}>
              <div className={styles.formGrid2}>
                <FormField id="warranty-title" label="Thanh bảo hành — Tiêu đề đậm">
                  <input
                    id="warranty-title"
                    className="admin-input"
                    value={doc.home.warranty.title}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          warranty: { ...prev.home.warranty, title: e.target.value },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField id="warranty-desc" label="Thanh bảo hành — Mô tả chi tiết">
                  <input
                    id="warranty-desc"
                    className="admin-input"
                    value={doc.home.warranty.description}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          warranty: { ...prev.home.warranty, description: e.target.value },
                        },
                      }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.formGrid3}>
                <FormField
                  id="combo-title-tpl"
                  label="Tiêu đề mục Combo"
                  hint="Có thể dùng {count} (VD: {count} combo theo nhu cầu)."
                >
                  <input
                    id="combo-title-tpl"
                    className="admin-input"
                    value={doc.home.comboSection.titleTemplate}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          comboSection: {
                            ...prev.home.comboSection,
                            titleTemplate: e.target.value,
                          },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField id="bag-section-title" label="Tiêu đề mục Túi lẻ">
                  <input
                    id="bag-section-title"
                    className="admin-input"
                    value={doc.home.singleBagSection.title}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          singleBagSection: {
                            ...prev.home.singleBagSection,
                            title: e.target.value,
                          },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField id="acc-section-title" label="Tiêu đề mục Phụ kiện">
                  <input
                    id="acc-section-title"
                    className="admin-input"
                    value={doc.home.accessorySection.title}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          accessorySection: {
                            ...prev.home.accessorySection,
                            title: e.target.value,
                          },
                        },
                      }))
                    }
                  />
                </FormField>
              </div>

              <FormField id="combo-subtitle" label="Mô tả phụ mục Combo">
                <input
                  id="combo-subtitle"
                  className="admin-input"
                  value={doc.home.comboSection.subtitle}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      home: {
                        ...prev.home,
                        comboSection: { ...prev.home.comboSection, subtitle: e.target.value },
                      },
                    }))
                  }
                />
              </FormField>
            </div>
          </Panel>

          <Panel
            title="3. Bộ lọc nhu cầu Túi lẻ & Quy tắc tặng bơm tay"
            subtitle="Thay đổi ngưỡng tặng bơm tay sẽ đồng bộ trực tiếp cả thanh tiến độ trang chủ, trang chi tiết sản phẩm, giỏ hàng và bộ tính giá đơn hàng trên máy chủ."
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<PlusIcon size={14} />}
                onClick={() =>
                  setDoc((prev) => ({
                    ...prev,
                    home: {
                      ...prev.home,
                      singleBagSection: {
                        ...prev.home.singleBagSection,
                        needChips: [
                          ...prev.home.singleBagSection.needChips,
                          {
                            id: `nhu-cau-${prev.home.singleBagSection.needChips.length + 1}`,
                            title: 'Nhu cầu mới',
                            sizeSummary: '',
                          },
                        ],
                      },
                    },
                  }))
                }
              >
                Thêm thẻ nhu cầu
              </Button>
            }
          >
            <div className={styles.stack}>
              <div className={styles.formGrid3}>
                <FormField id="need-filter-label" label="Nhãn thanh chọn nhu cầu">
                  <input
                    id="need-filter-label"
                    className="admin-input"
                    value={doc.home.singleBagSection.needFilterLabel}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          singleBagSection: {
                            ...prev.home.singleBagSection,
                            needFilterLabel: e.target.value,
                          },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField
                  id="gift-threshold"
                  label="Ngưỡng số túi lẻ tặng quà"
                  hint="Đặt 0 để ẩn ưu đãi tặng quà."
                >
                  <input
                    id="gift-threshold"
                    type="number"
                    min={0}
                    max={999}
                    className="admin-input mono"
                    value={doc.home.singleBagSection.giftThresholdSingleBags}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          singleBagSection: {
                            ...prev.home.singleBagSection,
                            giftThresholdSingleBags: Math.max(0, Number(e.target.value) || 0),
                          },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField id="gift-sku" label="Mã SKU quà tặng">
                  <input
                    id="gift-sku"
                    className="admin-input mono"
                    value={doc.home.singleBagSection.giftProductSku}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          singleBagSection: {
                            ...prev.home.singleBagSection,
                            giftProductSku: e.target.value,
                          },
                        },
                      }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.formGrid2}>
                <FormField
                  id="gift-pending-tpl"
                  label="Thông báo khi chưa đủ túi lẻ"
                  hint="Dùng {remaining} cho số túi còn thiếu."
                >
                  <input
                    id="gift-pending-tpl"
                    className="admin-input"
                    value={doc.home.singleBagSection.giftProgressPendingTemplate}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          singleBagSection: {
                            ...prev.home.singleBagSection,
                            giftProgressPendingTemplate: e.target.value,
                          },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField id="gift-reached-text" label="Thông báo khi đã đủ điều kiện quà tặng">
                  <input
                    id="gift-reached-text"
                    className="admin-input"
                    value={doc.home.singleBagSection.giftProgressReachedText}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        home: {
                          ...prev.home,
                          singleBagSection: {
                            ...prev.home.singleBagSection,
                            giftProgressReachedText: e.target.value,
                          },
                        },
                      }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.cardList}>
                {doc.home.singleBagSection.needChips.map((chip, idx) => (
                  <div key={idx} className={styles.subCard}>
                    <div className={styles.subCardHeader}>
                      <span className={styles.subCardTitle}>
                        Thẻ nhu cầu #{idx + 1} · <span className="mono">{chip.id}</span>
                      </span>
                      <div className={styles.subCardActions}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={idx === 0}
                          onClick={() =>
                            setDoc((prev) => ({
                              ...prev,
                              home: {
                                ...prev.home,
                                singleBagSection: {
                                  ...prev.home.singleBagSection,
                                  needChips: moveItem(prev.home.singleBagSection.needChips, idx, -1),
                                },
                              },
                            }))
                          }
                        >
                          <ArrowUpIcon size={13} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={idx === doc.home.singleBagSection.needChips.length - 1}
                          onClick={() =>
                            setDoc((prev) => ({
                              ...prev,
                              home: {
                                ...prev.home,
                                singleBagSection: {
                                  ...prev.home.singleBagSection,
                                  needChips: moveItem(prev.home.singleBagSection.needChips, idx, 1),
                                },
                              },
                            }))
                          }
                        >
                          <ArrowDownIcon size={13} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setDoc((prev) => ({
                              ...prev,
                              home: {
                                ...prev.home,
                                singleBagSection: {
                                  ...prev.home.singleBagSection,
                                  needChips: prev.home.singleBagSection.needChips.filter(
                                    (_, i) => i !== idx,
                                  ),
                                },
                              },
                            }))
                          }
                        >
                          <TrashIcon size={14} />
                        </Button>
                      </div>
                    </div>
                    <div className={styles.formGrid3}>
                      <FormField id={`chip-id-${idx}`} label="Mã nhu cầu (UsageNeed)">
                        <input
                          id={`chip-id-${idx}`}
                          className="admin-input mono"
                          value={chip.id}
                          onChange={(e) =>
                            setDoc((prev) => ({
                              ...prev,
                              home: {
                                ...prev.home,
                                singleBagSection: {
                                  ...prev.home.singleBagSection,
                                  needChips: prev.home.singleBagSection.needChips.map((c, i) =>
                                    i === idx ? { ...c, id: e.target.value } : c,
                                  ),
                                },
                              },
                            }))
                          }
                        />
                      </FormField>
                      <FormField id={`chip-title-${idx}`} label="Tên hiển thị">
                        <input
                          id={`chip-title-${idx}`}
                          className="admin-input"
                          value={chip.title}
                          onChange={(e) =>
                            setDoc((prev) => ({
                              ...prev,
                              home: {
                                ...prev.home,
                                singleBagSection: {
                                  ...prev.home.singleBagSection,
                                  needChips: prev.home.singleBagSection.needChips.map((c, i) =>
                                    i === idx ? { ...c, title: e.target.value } : c,
                                  ),
                                },
                              },
                            }))
                          }
                        />
                      </FormField>
                      <FormField id={`chip-sizes-${idx}`} label="Tóm tắt cỡ gợi ý">
                        <input
                          id={`chip-sizes-${idx}`}
                          className="admin-input"
                          value={chip.sizeSummary}
                          onChange={(e) =>
                            setDoc((prev) => ({
                              ...prev,
                              home: {
                                ...prev.home,
                                singleBagSection: {
                                  ...prev.home.singleBagSection,
                                  needChips: prev.home.singleBagSection.needChips.map((c, i) =>
                                    i === idx ? { ...c, sizeSummary: e.target.value } : c,
                                  ),
                                },
                              },
                            }))
                          }
                        />
                      </FormField>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 2: HOMEPAGE USAGE GUIDE STEPS */}
      {activeTab === 'guide' && (
        <Panel
          title="Hướng dẫn sử dụng trên trang chủ (#huong-dan-su-dung)"
          subtitle="Thêm, sửa, xóa, sắp xếp thứ tự và tải ảnh minh họa cho từng bước hướng dẫn."
          actions={
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<PlusIcon size={14} />}
              onClick={() =>
                setDoc((prev) => ({
                  ...prev,
                  home: {
                    ...prev.home,
                    usageGuideSection: {
                      ...prev.home.usageGuideSection,
                      steps: [
                        ...prev.home.usageGuideSection.steps,
                        {
                          stepNumber: prev.home.usageGuideSection.steps.length + 1,
                          title: 'Bước mới',
                          description: '',
                          imageUrl: '/images/home/guide-step-1.webp',
                          imageAlt: '',
                        },
                      ],
                    },
                  },
                }))
              }
            >
              Thêm bước hướng dẫn
            </Button>
          }
        >
          <div className={styles.stack}>
            <FormField id="guide-section-title" label="Tiêu đề mục hướng dẫn">
              <input
                id="guide-section-title"
                className="admin-input"
                value={doc.home.usageGuideSection.title}
                onChange={(e) =>
                  setDoc((prev) => ({
                    ...prev,
                    home: {
                      ...prev.home,
                      usageGuideSection: {
                        ...prev.home.usageGuideSection,
                        title: e.target.value,
                      },
                    },
                  }))
                }
              />
            </FormField>

            <div className={styles.cardList}>
              {doc.home.usageGuideSection.steps.map((step, idx) => (
                <div key={idx} className={styles.subCard}>
                  <div className={styles.subCardHeader}>
                    <span className={styles.subCardTitle}>
                      <Badge tone="info">Bước {idx + 1}</Badge>
                      <span>{step.title || 'Chưa đặt tiêu đề'}</span>
                    </span>
                    <div className={styles.subCardActions}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={idx === 0}
                        onClick={() =>
                          setDoc((prev) => ({
                            ...prev,
                            home: {
                              ...prev.home,
                              usageGuideSection: {
                                ...prev.home.usageGuideSection,
                                steps: moveItem(prev.home.usageGuideSection.steps, idx, -1),
                              },
                            },
                          }))
                        }
                      >
                        <ArrowUpIcon size={13} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={idx === doc.home.usageGuideSection.steps.length - 1}
                        onClick={() =>
                          setDoc((prev) => ({
                            ...prev,
                            home: {
                              ...prev.home,
                              usageGuideSection: {
                                ...prev.home.usageGuideSection,
                                steps: moveItem(prev.home.usageGuideSection.steps, idx, 1),
                              },
                            },
                          }))
                        }
                      >
                        <ArrowDownIcon size={13} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDoc((prev) => ({
                            ...prev,
                            home: {
                              ...prev.home,
                              usageGuideSection: {
                                ...prev.home.usageGuideSection,
                                steps: prev.home.usageGuideSection.steps.filter((_, i) => i !== idx),
                              },
                            },
                          }))
                        }
                      >
                        <TrashIcon size={14} />
                      </Button>
                    </div>
                  </div>

                  <div className={styles.formGrid2}>
                    <FormField id={`guide-title-${idx}`} label="Tiêu đề bước">
                      <input
                        id={`guide-title-${idx}`}
                        className="admin-input"
                        value={step.title}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            home: {
                              ...prev.home,
                              usageGuideSection: {
                                ...prev.home.usageGuideSection,
                                steps: prev.home.usageGuideSection.steps.map((s, i) =>
                                  i === idx ? { ...s, title: e.target.value } : s,
                                ),
                              },
                            },
                          }))
                        }
                      />
                    </FormField>
                    <FormField id={`guide-alt-${idx}`} label="Mô tả ảnh (alt text)">
                      <input
                        id={`guide-alt-${idx}`}
                        className="admin-input"
                        value={step.imageAlt}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            home: {
                              ...prev.home,
                              usageGuideSection: {
                                ...prev.home.usageGuideSection,
                                steps: prev.home.usageGuideSection.steps.map((s, i) =>
                                  i === idx ? { ...s, imageAlt: e.target.value } : s,
                                ),
                              },
                            },
                          }))
                        }
                      />
                    </FormField>
                  </div>

                  <FormField id={`guide-desc-${idx}`} label="Nội dung hướng dẫn bước">
                    <textarea
                      id={`guide-desc-${idx}`}
                      className="admin-textarea"
                      rows={2}
                      value={step.description}
                      onChange={(e) =>
                        setDoc((prev) => ({
                          ...prev,
                          home: {
                            ...prev.home,
                            usageGuideSection: {
                              ...prev.home.usageGuideSection,
                              steps: prev.home.usageGuideSection.steps.map((s, i) =>
                                i === idx ? { ...s, description: e.target.value } : s,
                              ),
                            },
                          },
                        }))
                      }
                    />
                  </FormField>

                  <FormField id={`guide-img-${idx}`} label="Ảnh minh họa bước">
                    <ImageFieldWithUpload
                      id={`guide-img-${idx}`}
                      folder="guides"
                      value={step.imageUrl}
                      isPreviewMode={isUsingPreview}
                      onChange={(url) =>
                        setDoc((prev) => ({
                          ...prev,
                          home: {
                            ...prev.home,
                            usageGuideSection: {
                              ...prev.home.usageGuideSection,
                              steps: prev.home.usageGuideSection.steps.map((s, i) =>
                                i === idx ? { ...s, imageUrl: url } : s,
                              ),
                            },
                          },
                        }))
                      }
                    />
                  </FormField>
                </div>
              ))}
            </div>
          </div>
        </Panel>
      )}

      {/* TAB 3: CUSTOMER REVIEWS */}
      {activeTab === 'reviews' && (
        <Panel
          title="Đánh giá từ khách hàng (#danh-gia)"
          subtitle="Thêm đánh giá thực tế kèm ảnh chụp sản phẩm để hiển thị ngay dưới chân trang chủ."
          actions={
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<PlusIcon size={14} />}
              onClick={() =>
                setDoc((prev) => ({
                  ...prev,
                  home: {
                    ...prev.home,
                    reviewsSection: {
                      ...prev.home.reviewsSection,
                      reviews: [
                        ...prev.home.reviewsSection.reviews,
                        {
                          id: `rev-${Date.now()}`,
                          customer: '',
                          product: '',
                          text: '',
                          imageUrl: '',
                          isPublished: true,
                        },
                      ],
                    },
                  },
                }))
              }
            >
              Thêm đánh giá
            </Button>
          }
        >
          <div className={styles.stack}>
            <div className={styles.formGrid2}>
              <FormField id="reviews-title" label="Tiêu đề mục đánh giá">
                <input
                  id="reviews-title"
                  className="admin-input"
                  value={doc.home.reviewsSection.title}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      home: {
                        ...prev.home,
                        reviewsSection: { ...prev.home.reviewsSection, title: e.target.value },
                      },
                    }))
                  }
                />
              </FormField>
              <FormField id="reviews-empty" label="Thông báo khi chưa có đánh giá công bố">
                <input
                  id="reviews-empty"
                  className="admin-input"
                  value={doc.home.reviewsSection.emptyText}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      home: {
                        ...prev.home,
                        reviewsSection: { ...prev.home.reviewsSection, emptyText: e.target.value },
                      },
                    }))
                  }
                />
              </FormField>
            </div>

            {doc.home.reviewsSection.reviews.length === 0 ? (
              <Alert
                tone="info"
                title="Chưa có đánh giá nào"
                description="Nhấn “Thêm đánh giá” ở góc phải để thêm phản hồi thực tế của khách hàng."
              />
            ) : (
              <div className={styles.cardList}>
                {doc.home.reviewsSection.reviews.map((rev, idx) => (
                  <div key={rev.id || idx} className={styles.subCard}>
                    <div className={styles.subCardHeader}>
                      <span className={styles.subCardTitle}>
                        Đánh giá #{idx + 1}
                        <Badge tone={rev.isPublished ? 'success' : 'neutral'}>
                          {rev.isPublished ? 'Đang công bố' : 'Đang ẩn'}
                        </Badge>
                      </span>
                      <div className={styles.subCardActions}>
                        <label className={styles.checkToggle}>
                          <input
                            type="checkbox"
                            checked={rev.isPublished}
                            onChange={(e) =>
                              setDoc((prev) => ({
                                ...prev,
                                home: {
                                  ...prev.home,
                                  reviewsSection: {
                                    ...prev.home.reviewsSection,
                                    reviews: prev.home.reviewsSection.reviews.map((r, i) =>
                                      i === idx ? { ...r, isPublished: e.target.checked } : r,
                                    ),
                                  },
                                },
                              }))
                            }
                          />
                          <span>Công bố</span>
                        </label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setDoc((prev) => ({
                              ...prev,
                              home: {
                                ...prev.home,
                                reviewsSection: {
                                  ...prev.home.reviewsSection,
                                  reviews: prev.home.reviewsSection.reviews.filter(
                                    (_, i) => i !== idx,
                                  ),
                                },
                              },
                            }))
                          }
                        >
                          <TrashIcon size={14} />
                        </Button>
                      </div>
                    </div>

                    <div className={styles.formGrid2}>
                      <FormField id={`rev-cust-${idx}`} label="Tên khách hàng">
                        <input
                          id={`rev-cust-${idx}`}
                          className="admin-input"
                          placeholder="VD: Chị Minh Hằng, Hà Nội"
                          value={rev.customer}
                          onChange={(e) =>
                            setDoc((prev) => ({
                              ...prev,
                              home: {
                                ...prev.home,
                                reviewsSection: {
                                  ...prev.home.reviewsSection,
                                  reviews: prev.home.reviewsSection.reviews.map((r, i) =>
                                    i === idx ? { ...r, customer: e.target.value } : r,
                                  ),
                                },
                              },
                            }))
                          }
                        />
                      </FormField>
                      <FormField id={`rev-prod-${idx}`} label="Sản phẩm đã mua">
                        <input
                          id={`rev-prod-${idx}`}
                          className="admin-input"
                          placeholder="VD: Combo Chăn Ga + Bơm điện"
                          value={rev.product}
                          onChange={(e) =>
                            setDoc((prev) => ({
                              ...prev,
                              home: {
                                ...prev.home,
                                reviewsSection: {
                                  ...prev.home.reviewsSection,
                                  reviews: prev.home.reviewsSection.reviews.map((r, i) =>
                                    i === idx ? { ...r, product: e.target.value } : r,
                                  ),
                                },
                              },
                            }))
                          }
                        />
                      </FormField>
                    </div>

                    <FormField id={`rev-text-${idx}`} label="Nội dung nhận xét">
                      <textarea
                        id={`rev-text-${idx}`}
                        className="admin-textarea"
                        rows={2}
                        value={rev.text}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            home: {
                              ...prev.home,
                              reviewsSection: {
                                ...prev.home.reviewsSection,
                                reviews: prev.home.reviewsSection.reviews.map((r, i) =>
                                  i === idx ? { ...r, text: e.target.value } : r,
                                ),
                              },
                            },
                          }))
                        }
                      />
                    </FormField>

                    <FormField id={`rev-img-${idx}`} label="Ảnh đánh giá (tùy chọn)">
                      <ImageFieldWithUpload
                        id={`rev-img-${idx}`}
                        folder="reviews"
                        value={rev.imageUrl}
                        isPreviewMode={isUsingPreview}
                        onChange={(url) =>
                          setDoc((prev) => ({
                            ...prev,
                            home: {
                              ...prev.home,
                              reviewsSection: {
                                ...prev.home.reviewsSection,
                                reviews: prev.home.reviewsSection.reviews.map((r, i) =>
                                  i === idx ? { ...r, imageUrl: url } : r,
                                ),
                              },
                            },
                          }))
                        }
                      />
                    </FormField>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Panel>
      )}

      {/* TAB 4: SHOWCASE PAGE (/san-pham) */}
      {activeTab === 'showcase' && (
        <div className={styles.stack}>
          <Panel title="Hero & 5 điểm nổi bật trên trang /san-pham">
            <div className={styles.stack}>
              <div className={styles.formGrid2}>
                <FormField id="sc-hero-title" label="Tiêu đề Hero">
                  <input
                    id="sc-hero-title"
                    className="admin-input"
                    value={doc.showcase.heroTitle}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        showcase: { ...prev.showcase, heroTitle: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="sc-hero-sub" label="Phụ đề Hero">
                  <input
                    id="sc-hero-sub"
                    className="admin-input"
                    value={doc.showcase.heroSubtitle}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        showcase: { ...prev.showcase, heroSubtitle: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="sc-hero-cta" label="Nút cuộn bộ sưu tập">
                  <input
                    id="sc-hero-cta"
                    className="admin-input"
                    value={doc.showcase.heroCtaLabel}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        showcase: { ...prev.showcase, heroCtaLabel: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="sc-hero-img" label="Ảnh trung tâm Hero">
                  <ImageFieldWithUpload
                    id="sc-hero-img"
                    folder="showcase"
                    value={doc.showcase.heroImageUrl}
                    isPreviewMode={isUsingPreview}
                    onChange={(url) =>
                      setDoc((prev) => ({
                        ...prev,
                        showcase: { ...prev.showcase, heroImageUrl: url },
                      }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.cardList}>
                {doc.showcase.heroAnnotations.map((note, idx) => (
                  <div key={note.id || idx} className={styles.formGrid2}>
                    <FormField id={`sc-note-label-${idx}`} label={`Nhãn điểm nổi bật #${idx + 1}`}>
                      <input
                        id={`sc-note-label-${idx}`}
                        className="admin-input"
                        value={note.label}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            showcase: {
                              ...prev.showcase,
                              heroAnnotations: prev.showcase.heroAnnotations.map((a, i) =>
                                i === idx ? { ...a, label: e.target.value } : a,
                              ),
                            },
                          }))
                        }
                      />
                    </FormField>
                    <FormField id={`sc-note-pos-${idx}`} label="Vị trí hiển thị">
                      <select
                        id={`sc-note-pos-${idx}`}
                        className="admin-select"
                        value={note.position}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            showcase: {
                              ...prev.showcase,
                              heroAnnotations: prev.showcase.heroAnnotations.map((a, i) =>
                                i === idx
                                  ? {
                                      ...a,
                                      position: e.target
                                        .value as StorefrontContentDocument['showcase']['heroAnnotations'][number]['position'],
                                    }
                                  : a,
                              ),
                            },
                          }))
                        }
                      >
                        <option value="leftTop">Trái trên</option>
                        <option value="leftBottom">Trái dưới</option>
                        <option value="rightTop">Phải trên</option>
                        <option value="rightMid">Phải giữa</option>
                        <option value="rightBottom">Phải dưới</option>
                      </select>
                    </FormField>
                  </div>
                ))}
              </div>
            </div>
          </Panel>

          <Panel
            title="Carousel sản phẩm nổi bật (/san-pham)"
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<PlusIcon size={14} />}
                onClick={() =>
                  setDoc((prev) => ({
                    ...prev,
                    showcase: {
                      ...prev.showcase,
                      featuredItems: [
                        ...prev.showcase.featuredItems,
                        {
                          sku: 'BAG-60X40',
                          slug: 'tui-hut-chan-khong-60x40',
                          displayTitle: 'Sản phẩm nổi bật mới',
                          subtitle: '',
                          dimensionsLabel: '',
                          imageUrl: '/images/showcase/tui-70x50.png',
                          imageAlt: '',
                          glowColor: 'rgba(116, 162, 122, 0.64)',
                          titleColor: '#B5DBB9',
                          scaleFactor: 1,
                        },
                      ],
                    },
                  }))
                }
              >
                Thêm mục Carousel
              </Button>
            }
          >
            <div className={styles.stack}>
              <div className={styles.formGrid2}>
                <FormField id="sc-car-eye" label="Tiêu đề Carousel">
                  <input
                    id="sc-car-eye"
                    className="admin-input"
                    value={doc.showcase.carouselEyebrow}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        showcase: { ...prev.showcase, carouselEyebrow: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="sc-car-sub" label="Phụ đề Carousel">
                  <input
                    id="sc-car-sub"
                    className="admin-input"
                    value={doc.showcase.carouselSubheading}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        showcase: { ...prev.showcase, carouselSubheading: e.target.value },
                      }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.cardList}>
                {doc.showcase.featuredItems.map((item, idx) => (
                  <div key={`${item.sku}-${idx}`} className={styles.subCard}>
                    <div className={styles.subCardHeader}>
                      <span className={styles.subCardTitle}>
                        Slide #{idx + 1} · <span className="mono">{item.sku}</span>
                      </span>
                      <div className={styles.subCardActions}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setDoc((prev) => ({
                              ...prev,
                              showcase: {
                                ...prev.showcase,
                                featuredItems: prev.showcase.featuredItems.filter(
                                  (_, i) => i !== idx,
                                ),
                              },
                            }))
                          }
                        >
                          <TrashIcon size={14} />
                        </Button>
                      </div>
                    </div>
                    <div className={styles.formGrid3}>
                      <FormField id={`sc-item-sku-${idx}`} label="SKU liên kết giá/kho">
                        <input
                          id={`sc-item-sku-${idx}`}
                          className="admin-input mono"
                          value={item.sku}
                          onChange={(e) =>
                            setDoc((prev) => ({
                              ...prev,
                              showcase: {
                                ...prev.showcase,
                                featuredItems: prev.showcase.featuredItems.map((x, i) =>
                                  i === idx ? { ...x, sku: e.target.value } : x,
                                ),
                              },
                            }))
                          }
                        />
                      </FormField>
                      <FormField id={`sc-item-title-${idx}`} label="Tên hiển thị">
                        <input
                          id={`sc-item-title-${idx}`}
                          className="admin-input"
                          value={item.displayTitle}
                          onChange={(e) =>
                            setDoc((prev) => ({
                              ...prev,
                              showcase: {
                                ...prev.showcase,
                                featuredItems: prev.showcase.featuredItems.map((x, i) =>
                                  i === idx ? { ...x, displayTitle: e.target.value } : x,
                                ),
                              },
                            }))
                          }
                        />
                      </FormField>
                      <FormField id={`sc-item-dim-${idx}`} label="Quy cách hiển thị">
                        <input
                          id={`sc-item-dim-${idx}`}
                          className="admin-input"
                          value={item.dimensionsLabel}
                          onChange={(e) =>
                            setDoc((prev) => ({
                              ...prev,
                              showcase: {
                                ...prev.showcase,
                                featuredItems: prev.showcase.featuredItems.map((x, i) =>
                                  i === idx ? { ...x, dimensionsLabel: e.target.value } : x,
                                ),
                              },
                            }))
                          }
                        />
                      </FormField>
                    </div>
                    <FormField id={`sc-item-sub-${idx}`} label="Mô tả ngắn">
                      <input
                        id={`sc-item-sub-${idx}`}
                        className="admin-input"
                        value={item.subtitle}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            showcase: {
                              ...prev.showcase,
                              featuredItems: prev.showcase.featuredItems.map((x, i) =>
                                i === idx ? { ...x, subtitle: e.target.value } : x,
                              ),
                            },
                          }))
                        }
                      />
                    </FormField>
                    <FormField id={`sc-item-img-${idx}`} label="Ảnh sản phẩm (PNG/WEBP)">
                      <ImageFieldWithUpload
                        id={`sc-item-img-${idx}`}
                        folder="showcase"
                        value={item.imageUrl}
                        isPreviewMode={isUsingPreview}
                        onChange={(url) =>
                          setDoc((prev) => ({
                            ...prev,
                            showcase: {
                              ...prev.showcase,
                              featuredItems: prev.showcase.featuredItems.map((x, i) =>
                                i === idx ? { ...x, imageUrl: url } : x,
                              ),
                            },
                          }))
                        }
                      />
                    </FormField>
                  </div>
                ))}
              </div>
            </div>
          </Panel>

          <Panel title="Mục Trải nghiệm thực tế (Editorial cuối trang /san-pham)">
            <div className={styles.stack}>
              <div className={styles.formGrid2}>
                <FormField id="sc-ed-eye" label="Nhãn Eyebrow">
                  <input
                    id="sc-ed-eye"
                    className="admin-input"
                    value={doc.showcase.editorial.eyebrow}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        showcase: {
                          ...prev.showcase,
                          editorial: { ...prev.showcase.editorial, eyebrow: e.target.value },
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField id="sc-ed-heading" label="Tiêu đề lớn">
                  <input
                    id="sc-ed-heading"
                    className="admin-input"
                    value={doc.showcase.editorial.heading}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        showcase: {
                          ...prev.showcase,
                          editorial: { ...prev.showcase.editorial, heading: e.target.value },
                        },
                      }))
                    }
                  />
                </FormField>
              </div>
              <FormField id="sc-ed-body" label="Đoạn mô tả">
                <textarea
                  id="sc-ed-body"
                  className="admin-textarea"
                  rows={3}
                  value={doc.showcase.editorial.body}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      showcase: {
                        ...prev.showcase,
                        editorial: { ...prev.showcase.editorial, body: e.target.value },
                      },
                    }))
                  }
                />
              </FormField>
              <FormField id="sc-ed-bg" label="Ảnh nền Editorial">
                <ImageFieldWithUpload
                  id="sc-ed-bg"
                  folder="showcase"
                  value={doc.showcase.editorial.backgroundImageUrl}
                  isPreviewMode={isUsingPreview}
                  onChange={(url) =>
                    setDoc((prev) => ({
                      ...prev,
                      showcase: {
                        ...prev.showcase,
                        editorial: { ...prev.showcase.editorial, backgroundImageUrl: url },
                      },
                    }))
                  }
                />
              </FormField>
              <div className={styles.formGrid3}>
                {doc.showcase.editorial.metrics.map((metric, idx) => (
                  <div key={idx} className={styles.subCard}>
                    <FormField id={`sc-met-val-${idx}`} label={`Chỉ số #${idx + 1}`}>
                      <input
                        id={`sc-met-val-${idx}`}
                        className="admin-input"
                        value={metric.value}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            showcase: {
                              ...prev.showcase,
                              editorial: {
                                ...prev.showcase.editorial,
                                metrics: prev.showcase.editorial.metrics.map((m, i) =>
                                  i === idx ? { ...m, value: e.target.value } : m,
                                ),
                              },
                            },
                          }))
                        }
                      />
                    </FormField>
                    <FormField id={`sc-met-lbl-${idx}`} label="Nhãn mô tả">
                      <input
                        id={`sc-met-lbl-${idx}`}
                        className="admin-input"
                        value={metric.label}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            showcase: {
                              ...prev.showcase,
                              editorial: {
                                ...prev.showcase.editorial,
                                metrics: prev.showcase.editorial.metrics.map((m, i) =>
                                  i === idx ? { ...m, label: e.target.value } : m,
                                ),
                              },
                            },
                          }))
                        }
                      />
                    </FormField>
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 5: HEADER, FOOTER, GLOBAL SITE META & PRODUCT DETAIL LABELS */}
      {activeTab === 'chrome' && (
        <div className={styles.stack}>
          <Panel title="Thông tin thương hiệu, Header & Footer">
            <div className={styles.stack}>
              <div className={styles.formGrid2}>
                <FormField id="site-brand" label="Tên thương hiệu">
                  <input
                    id="site-brand"
                    className="admin-input"
                    value={doc.siteMeta.brandName}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        siteMeta: { ...prev.siteMeta, brandName: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="site-logo" label="Logo Header & Footer">
                  <ImageFieldWithUpload
                    id="site-logo"
                    folder="cms"
                    value={doc.siteMeta.headerLogoUrl}
                    isPreviewMode={isUsingPreview}
                    onChange={(url) =>
                      setDoc((prev) => ({
                        ...prev,
                        siteMeta: { ...prev.siteMeta, headerLogoUrl: url },
                      }))
                    }
                  />
                </FormField>
                <FormField id="site-footer-desc" label="Mô tả ngắn chân trang">
                  <input
                    id="site-footer-desc"
                    className="admin-input"
                    value={doc.siteMeta.footerDescription}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        siteMeta: { ...prev.siteMeta, footerDescription: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="site-footer-copy" label="Dòng bản quyền chân trang">
                  <input
                    id="site-footer-copy"
                    className="admin-input"
                    value={doc.siteMeta.footerCopyright}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        siteMeta: { ...prev.siteMeta, footerCopyright: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="site-zalo" label="Đường dẫn Zalo OA (tùy chọn)">
                  <input
                    id="site-zalo"
                    className="admin-input mono"
                    placeholder="https://zalo.me/..."
                    value={doc.siteMeta.zaloOaUrl}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        siteMeta: { ...prev.siteMeta, zaloOaUrl: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="site-delivery" label="Thời gian giao hàng dự kiến (trang đặt thành công)">
                  <input
                    id="site-delivery"
                    className="admin-input"
                    placeholder="VD: Nội thành 1–2 ngày, tỉnh 3–4 ngày"
                    value={doc.siteMeta.deliveryEstimate}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        siteMeta: { ...prev.siteMeta, deliveryEstimate: e.target.value },
                      }))
                    }
                  />
                </FormField>
              </div>
            </div>
          </Panel>

          <Panel
            title="Liên kết điều hướng Header"
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<PlusIcon size={14} />}
                onClick={() =>
                  setDoc((prev) => ({
                    ...prev,
                    siteMeta: {
                      ...prev.siteMeta,
                      headerNavLinks: [
                        ...prev.siteMeta.headerNavLinks,
                        { label: 'Mục mới', to: '/thong-tin/gioi-thieu' },
                      ],
                    },
                  }))
                }
              >
                Thêm liên kết Header
              </Button>
            }
          >
            <div className={styles.cardList}>
              {doc.siteMeta.headerNavLinks.map((link, idx) => (
                <div key={idx} className={styles.subCard}>
                  <div className={styles.formGrid3}>
                    <FormField id={`nav-lbl-${idx}`} label="Tên hiển thị">
                      <input
                        id={`nav-lbl-${idx}`}
                        className="admin-input"
                        value={link.label}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            siteMeta: {
                              ...prev.siteMeta,
                              headerNavLinks: prev.siteMeta.headerNavLinks.map((l, i) =>
                                i === idx ? { ...l, label: e.target.value } : l,
                              ),
                            },
                          }))
                        }
                      />
                    </FormField>
                    <FormField id={`nav-to-${idx}`} label="Đường dẫn (/, /#combo, /mua-si...)">
                      <input
                        id={`nav-to-${idx}`}
                        className="admin-input mono"
                        value={link.to}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            siteMeta: {
                              ...prev.siteMeta,
                              headerNavLinks: prev.siteMeta.headerNavLinks.map((l, i) =>
                                i === idx ? { ...l, to: e.target.value } : l,
                              ),
                            },
                          }))
                        }
                      />
                    </FormField>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDoc((prev) => ({
                            ...prev,
                            siteMeta: {
                              ...prev.siteMeta,
                              headerNavLinks: prev.siteMeta.headerNavLinks.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                      >
                        <TrashIcon size={14} /> Xóa
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title="Liên kết chân trang (Footer)"
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<PlusIcon size={14} />}
                onClick={() =>
                  setDoc((prev) => ({
                    ...prev,
                    siteMeta: {
                      ...prev.siteMeta,
                      footerLinks: [
                        ...prev.siteMeta.footerLinks,
                        { label: 'Trang mới', to: '/thong-tin/gioi-thieu' },
                      ],
                    },
                  }))
                }
              >
                Thêm liên kết Footer
              </Button>
            }
          >
            <div className={styles.cardList}>
              {doc.siteMeta.footerLinks.map((link, idx) => (
                <div key={idx} className={styles.subCard}>
                  <div className={styles.formGrid3}>
                    <FormField id={`foot-lbl-${idx}`} label="Tên hiển thị">
                      <input
                        id={`foot-lbl-${idx}`}
                        className="admin-input"
                        value={link.label}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            siteMeta: {
                              ...prev.siteMeta,
                              footerLinks: prev.siteMeta.footerLinks.map((l, i) =>
                                i === idx ? { ...l, label: e.target.value } : l,
                              ),
                            },
                          }))
                        }
                      />
                    </FormField>
                    <FormField id={`foot-to-${idx}`} label="Đường dẫn">
                      <input
                        id={`foot-to-${idx}`}
                        className="admin-input mono"
                        value={link.to}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            siteMeta: {
                              ...prev.siteMeta,
                              footerLinks: prev.siteMeta.footerLinks.map((l, i) =>
                                i === idx ? { ...l, to: e.target.value } : l,
                              ),
                            },
                          }))
                        }
                      />
                    </FormField>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDoc((prev) => ({
                            ...prev,
                            siteMeta: {
                              ...prev.siteMeta,
                              footerLinks: prev.siteMeta.footerLinks.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                      >
                        <TrashIcon size={14} /> Xóa
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title="Cấu hình chung cho trang Chi tiết sản phẩm (/san-pham/:slug)"
            subtitle="Chỉnh tên 3 tab mặc định, ghi chú ưu đãi túi lẻ và nội dung hướng dẫn/bảo hành mặc định khi sản phẩm chưa có nội dung riêng."
          >
            <div className={styles.stack}>
              <div className={styles.formGrid3}>
                <FormField id="pd-tab1" label="Tên Tab 1">
                  <input
                    id="pd-tab1"
                    className="admin-input"
                    value={doc.productDetail.suitableTabLabel}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        productDetail: { ...prev.productDetail, suitableTabLabel: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="pd-tab2" label="Tên Tab 2">
                  <input
                    id="pd-tab2"
                    className="admin-input"
                    value={doc.productDetail.usageTabLabel}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        productDetail: { ...prev.productDetail, usageTabLabel: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="pd-tab3" label="Tên Tab 3">
                  <input
                    id="pd-tab3"
                    className="admin-input"
                    value={doc.productDetail.warrantyTabLabel}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        productDetail: { ...prev.productDetail, warrantyTabLabel: e.target.value },
                      }))
                    }
                  />
                </FormField>
              </div>
              <FormField
                id="pd-promo"
                label="Ghi chú ưu đãi túi lẻ"
                hint="Dùng {threshold} để tự điền ngưỡng số túi lẻ."
              >
                <input
                  id="pd-promo"
                  className="admin-input"
                  value={doc.productDetail.singleBagPromoTemplate}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      productDetail: {
                        ...prev.productDetail,
                        singleBagPromoTemplate: e.target.value,
                      },
                    }))
                  }
                />
              </FormField>
              <div className={styles.formGrid2}>
                <FormField id="pd-default-usage" label="Hướng dẫn sử dụng mặc định">
                  <textarea
                    id="pd-default-usage"
                    className="admin-textarea"
                    rows={3}
                    value={doc.productDetail.defaultUsageGuide}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        productDetail: { ...prev.productDetail, defaultUsageGuide: e.target.value },
                      }))
                    }
                  />
                </FormField>
                <FormField id="pd-default-warranty" label="Thông tin bảo hành mặc định">
                  <textarea
                    id="pd-default-warranty"
                    className="admin-textarea"
                    rows={3}
                    value={doc.productDetail.defaultWarrantyInfo}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        productDetail: {
                          ...prev.productDetail,
                          defaultWarrantyInfo: e.target.value,
                        },
                      }))
                    }
                  />
                </FormField>
              </div>
              <div className={styles.formGrid2}>
                <FormField id="pd-link-lbl" label="Nhãn liên kết chính sách bảo hành">
                  <input
                    id="pd-link-lbl"
                    className="admin-input"
                    value={doc.productDetail.warrantyPolicyLinkLabel}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        productDetail: {
                          ...prev.productDetail,
                          warrantyPolicyLinkLabel: e.target.value,
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField id="pd-link-to" label="Đường dẫn chính sách bảo hành">
                  <input
                    id="pd-link-to"
                    className="admin-input mono"
                    value={doc.productDetail.warrantyPolicyLinkTo}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        productDetail: {
                          ...prev.productDetail,
                          warrantyPolicyLinkTo: e.target.value,
                        },
                      }))
                    }
                  />
                </FormField>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* Sticky Save Bar */}
      <div className={styles.stickyBar}>
        <span style={{ fontSize: '0.82rem', color: 'var(--admin-ink-muted)' }}>
          {updatedAtUtc
            ? `Cập nhật gần nhất: ${new Date(updatedAtUtc).toLocaleString('vi-VN')}`
            : 'Chỉnh sửa trực tiếp và bấm Lưu thay đổi để cập nhật lên cửa hàng.'}
        </span>
        <Button
          variant="primary"
          size="md"
          isLoading={isSaving}
          disabled={isLoading}
          onClick={() => void handleSaveAll()}
        >
          Lưu toàn bộ thay đổi CMS
        </Button>
      </div>
    </div>
  );
}
