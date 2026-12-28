# KẾT QUẢ BENCHMARK EDUHUB
- Thời điểm đo: `2026-12-25 05:02:45`
- Tổng số document MongoDB: **6,016**

## 1. So sánh Trước & Sau khi tạo Index (MongoDB)
| Truy vấn | Index sử dụng | Trước (Stage) | Trước (Docs quét) | Trước (ms) | Sau (Stage) | Sau (Docs quét) | Sau (ms) | Kết quả trả về |
| :--- | :--- | :--- | ---: | ---: | :--- | ---: | ---: | ---: |
| Tìm nội dung text ('vạn vật hấp dẫn') | `idx_text_content` | `COLLSCAN` | 6,016 | 10.91 | `TEXT` | 2,025 | 18.28 | 319 |
| Lọc K1 + Physics + pdf, sort mới nhất | `idx_dept_course_type_time` | `IXSCAN + SORT` | 3,008 | 10.03 | `IXSCAN` | 535 | 5.52 | 535 |
| Tra 1 học liệu theo resourceId | `idx_unique_resource_id` | `IXSCAN` | 3,008 | 6.83 | `IXSCAN` | 1 | 5.75 | 1 |

## 2. Định tuyến phân tán (Targeted Routing vs. Scatter-Gather)
| Kiểu truy vấn | Điều kiện lọc | Shards tham gia | Docs quét | Thời gian TB (ms) |
| :--- | :--- | :--- | ---: | ---: |
| **Targeted Query** | `{departmentId: 'K1', resourceType: 'pdf'}` | `rsA` | 535 | 6.52 |
| **Scatter-Gather** | `{resourceType: 'pdf'}` | `rsA, rsB` | 6,016 | 5.38 |

## 3. Phân bố dữ liệu trên 2 Shard (K1 -> rsA, K2 -> rsB)
| Shard | Số document | Dung lượng (MB) |
| :--- | ---: | ---: |
| `rsA` | 3,008 | 2.38 |
| `rsB` | 3,008 | 2.41 |

## 4. Kiểm tra Index trên PostgreSQL (`EXPLAIN ANALYZE`)
| Truy vấn | Index / Plan | Rows | Thời gian (ms) |
| :--- | :--- | ---: | ---: |
| Lọc `(department_id, course_id, resource_type)` | `Bitmap Heap Scan` | 535 | 12.569 |
| Kiểm tra trùng `sha256` | `Index Scan` | 1 | 0.285 |

## 5. Thời gian 3 luồng nghiệp vụ chính (Upload / Tìm kiếm / Tải file)
- **Upload** (MinIO + PostgreSQL + MongoDB): **436.44 ms**
- **Tìm kiếm** (MongoDB `text-index` 55.8 ms + PostgreSQL 31.7 ms): **88.6 ms**
- **Tải file + kiểm tra SHA-256** (MinIO + PostgreSQL): **29.3 ms**

## 6. Đối chiếu số lượng hiện tại ở 3 hệ thống
- PostgreSQL: `6016` | MinIO: `16` | MongoDB: `6016`
