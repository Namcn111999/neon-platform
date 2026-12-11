-- Kiểm các bất biến cốt lõi. Mỗi khối DO phải chạy hết mà không ném lỗi ngoài ý muốn.
-- Chạy: psql -v ON_ERROR_STOP=1 -f db/tests/invariants.sql (trên DB đã nạp schema.sql, rồi bỏ DB đi)
BEGIN;
CREATE TEMP TABLE r(name text, ok boolean);
CREATE OR REPLACE FUNCTION expect_fail(name text, sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE sql; INSERT INTO r VALUES (name, false);
  EXCEPTION WHEN OTHERS THEN INSERT INTO r VALUES (name, true); END;
END $$;

INSERT INTO users (id,email,display_name,status) VALUES
 ('00000000-0000-0000-0000-000000000001','gv@x.vn','GV','active'),
 ('00000000-0000-0000-0000-000000000002','hs@x.vn','HS','active');
INSERT INTO products (id,type,name,status) VALUES ('00000000-0000-0000-0000-0000000000a1','course','K','active');
INSERT INTO orders (id,code,payer_id,subtotal,discount,total,expires_at,idempotency_key)
 VALUES ('00000000-0000-0000-0000-0000000000b1','DH-1','00000000-0000-0000-0000-000000000002',100,0,100,now()+interval '30 min','k1');
INSERT INTO payments (order_id,provider,provider_txn_id,amount,status) VALUES ('00000000-0000-0000-0000-0000000000b1','vnpay','T1',100,'succeeded');

SELECT expect_fail('đơn sai tổng', $q$INSERT INTO orders (code,payer_id,subtotal,discount,total,expires_at,idempotency_key) VALUES ('DH-2','00000000-0000-0000-0000-000000000002',100,10,100,now(),'k2')$q$);
SELECT expect_fail('hai payment thành công cùng đơn', $q$INSERT INTO payments (order_id,provider,provider_txn_id,amount,status) VALUES ('00000000-0000-0000-0000-0000000000b1','momo','T2',100,'succeeded')$q$);
SELECT expect_fail('trùng giao dịch cổng', $q$INSERT INTO payments (order_id,provider,provider_txn_id,amount,status) VALUES ('00000000-0000-0000-0000-0000000000b1','vnpay','T1',100,'failed')$q$);
SELECT expect_fail('entitlement không có đơn lẫn lý do', $q$INSERT INTO entitlements (beneficiary_id,product_id,source) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000a1','purchase')$q$);
SELECT expect_fail('cấp tay thiếu lý do', $q$INSERT INTO entitlements (beneficiary_id,product_id,source,granted_by) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000a1','manual_grant','00000000-0000-0000-0000-000000000001')$q$);
INSERT INTO entitlements (beneficiary_id,product_id,source,grant_reason,granted_by) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000a1','manual_grant','tặng thử','00000000-0000-0000-0000-000000000001');

-- câu hỏi, đề, lượt làm
INSERT INTO questions (id,created_by) VALUES ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-000000000001');
INSERT INTO question_versions (id,question_id,version_no,type,body,answer_spec,state,created_by)
 VALUES ('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000c1',1,'numeric','{}','{"value":12.7}','published','00000000-0000-0000-0000-000000000001');
SELECT expect_fail('sửa câu hỏi đã xuất bản', $q$UPDATE question_versions SET body='{"x":1}' WHERE id='00000000-0000-0000-0000-0000000000c2'$q$);
SELECT expect_fail('xóa câu hỏi đã xuất bản', $q$DELETE FROM question_versions WHERE id='00000000-0000-0000-0000-0000000000c2'$q$);
SELECT expect_fail('câu tự luận xuất bản thiếu barem', $q$INSERT INTO question_versions (question_id,version_no,type,body,answer_spec,state,created_by) VALUES ('00000000-0000-0000-0000-0000000000c1',2,'essay','{}','{}','published','00000000-0000-0000-0000-000000000001')$q$);
UPDATE question_versions SET state='retired' WHERE id='00000000-0000-0000-0000-0000000000c2';  -- được phép chuyển trạng thái tiến
INSERT INTO r VALUES ('chuyển published -> retired được', (SELECT state='retired' FROM question_versions WHERE id='00000000-0000-0000-0000-0000000000c2'));

INSERT INTO exams (id,slug,created_by) VALUES ('00000000-0000-0000-0000-0000000000d1','de-1','00000000-0000-0000-0000-000000000001');
INSERT INTO exam_versions (id,exam_id,version_no,title,duration_seconds,state) VALUES ('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-0000000000d1',1,'Đề',2700,'published');
INSERT INTO attempts (id,exam_version_id,user_id,ends_at,snapshot) VALUES ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-000000000002',now()+interval '45 min','{}');
SELECT expect_fail('hai lượt đang làm', $q$INSERT INTO attempts (exam_version_id,user_id,ends_at,snapshot) VALUES ('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-000000000002',now()+interval '45 min','{}')$q$);
SELECT expect_fail('sửa đề đã xuất bản', $q$UPDATE exam_versions SET title='Đổi' WHERE id='00000000-0000-0000-0000-0000000000d2'$q$);

INSERT INTO attempt_answers (attempt_id,question_version_id,answer,seq) VALUES ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000c2','{"v":12.7}',1);
INSERT INTO grading_records (attempt_id,question_version_id,points,max_points,method) VALUES ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000c2',0.25,0.25,'auto');
INSERT INTO grading_records (attempt_id,question_version_id,points,max_points,method,graded_by,reason) VALUES ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000c2',0,0.25,'regrade','00000000-0000-0000-0000-000000000001','đáp án đổi');
SELECT expect_fail('sửa điểm', $q$UPDATE grading_records SET points=1$q$);
SELECT expect_fail('xóa điểm', $q$DELETE FROM grading_records$q$);
SELECT expect_fail('chấm tay thiếu người chấm', $q$INSERT INTO grading_records (attempt_id,question_version_id,points,max_points,method) VALUES ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000c2',0,0.25,'manual')$q$);
INSERT INTO r VALUES ('điểm hiệu lực là bản mới nhất', (SELECT points=0 FROM effective_grades));

INSERT INTO audit_logs (action,object_type) VALUES ('test','x');
SELECT expect_fail('sửa nhật ký', $q$UPDATE audit_logs SET action='y'$q$);
SELECT expect_fail('xóa nhật ký', $q$DELETE FROM audit_logs$q$);


-- kiểm soát tăng trưởng dữ liệu: phân vùng và dọn dữ liệu cũ
SELECT create_month_partitions('notifications', (current_date - interval '14 months')::date, 1);
INSERT INTO notifications (user_id,type,created_at) VALUES ('00000000-0000-0000-0000-000000000002','t', now() - interval '14 months');
INSERT INTO r VALUES ('thông báo cũ nằm đúng phân vùng riêng', (SELECT count(*)=1 FROM notifications_default) IS NOT TRUE AND (SELECT count(*)=1 FROM notifications WHERE created_at < now() - interval '13 months'));
INSERT INTO r VALUES ('dọn phân vùng cũ xóa đúng 1 phân vùng', drop_old_partitions('notifications', now() - interval '12 months') = 1);
INSERT INTO r VALUES ('thông báo cũ đã bị dọn', (SELECT count(*)=0 FROM notifications WHERE created_at < now() - interval '13 months'));
INSERT INTO outbox_events (type,payload) VALUES ('OrderPaid','{}');
INSERT INTO r VALUES ('outbox vào phân vùng ngày hiện tại', (SELECT count(*)=1 FROM outbox_events_default) IS NOT TRUE AND (SELECT count(*)=1 FROM outbox_events));
INSERT INTO lesson_progress (user_id,lesson_key) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000f1');
INSERT INTO r VALUES ('tiến độ học nằm trong bảng phân vùng băm', (SELECT count(*)=1 FROM lesson_progress));
SELECT expect_fail('tiến độ trùng khóa', $q$INSERT INTO lesson_progress (user_id,lesson_key) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000f1')$q$);


-- thi thời gian thực
INSERT INTO users (id,email,display_name,status) VALUES ('00000000-0000-0000-0000-0000000000aa','hs2@x.vn','HS2','active');
INSERT INTO duels (id,challenger_id,opponent_id,invite_expires_at) VALUES ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',now()+interval '1 day');
SELECT expect_fail('thách đấu chính mình', $q$INSERT INTO duels (challenger_id,opponent_id,invite_expires_at) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002',now())$q$);
SELECT expect_fail('người thắng ngoài trận', $q$INSERT INTO duels (challenger_id,opponent_id,invite_expires_at,winner_id) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',now(),'00000000-0000-0000-0000-0000000000ff')$q$);
SELECT expect_fail('trận bỏ cuộc thiếu người bỏ', $q$INSERT INTO duels (challenger_id,opponent_id,invite_expires_at,status,finished_at) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',now(),'forfeited',now())$q$);
INSERT INTO duel_questions VALUES ('00000000-0000-0000-0000-0000000000d1',1,'00000000-0000-0000-0000-0000000000c2');
INSERT INTO duel_answers (duel_id,position,user_id,answer,is_correct,answered_ms) VALUES ('00000000-0000-0000-0000-0000000000d1',1,'00000000-0000-0000-0000-000000000002','{}',true,4200);
SELECT expect_fail('trả lời hai lần một câu', $q$INSERT INTO duel_answers (duel_id,position,user_id,is_correct,answered_ms) VALUES ('00000000-0000-0000-0000-0000000000d1',1,'00000000-0000-0000-0000-000000000002',false,100)$q$);
SELECT expect_fail('sửa đáp án đã chốt', $q$UPDATE duel_answers SET is_correct=false$q$);
INSERT INTO live_sessions (id,teacher_id,student_id,kind,scheduled_at,ends_at) VALUES ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','oral','2030-01-01 12:00+00','2030-01-01 12:20+00');
SELECT expect_fail('trùng giờ giáo viên', $q$INSERT INTO live_sessions (teacher_id,student_id,kind,scheduled_at,ends_at) VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000aa','oral','2030-01-01 12:10+00','2030-01-01 12:30+00')$q$);
INSERT INTO live_sessions (teacher_id,student_id,kind,scheduled_at,ends_at) VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000aa','oral','2030-01-01 12:20+00','2030-01-01 12:40+00');
INSERT INTO r VALUES ('buổi liền kề không bị coi là trùng', (SELECT count(*)=2 FROM live_sessions));
SELECT expect_fail('ghi hình khi chưa đủ đồng ý', $q$INSERT INTO live_sessions (teacher_id,student_id,kind,scheduled_at,ends_at,recording_file_id,record_consent_student) VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','oral','2030-02-01 12:00+00','2030-02-01 12:20+00',gen_random_uuid(),true)$q$);
SELECT expect_fail('thi giám sát thiếu đề', $q$INSERT INTO live_sessions (teacher_id,student_id,kind,scheduled_at,ends_at) VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','proctored_exam','2030-03-01 12:00+00','2030-03-01 12:20+00')$q$);
SELECT expect_fail('điểm vượt tối đa', $q$INSERT INTO live_session_scores VALUES ('00000000-0000-0000-0000-0000000000e1','Kiến thức',5,4,NULL)$q$);
SELECT expect_fail('hai kế hoạch học cùng lúc', $q$INSERT INTO study_plans (user_id,exam_date) VALUES ('00000000-0000-0000-0000-000000000002','2031-06-01'),('00000000-0000-0000-0000-000000000002','2031-06-02')$q$);


-- kiểm tra dữ liệu đầu vào ở lớp cuối
SELECT expect_fail('email sai định dạng', $q$INSERT INTO users (email,display_name) VALUES ('khong-hop-le','Tên')$q$);
SELECT expect_fail('email có khoảng trắng', $q$INSERT INTO users (email,display_name) VALUES ('a b@x.vn','Tên')$q$);
SELECT expect_fail('tên có thẻ HTML', $q$INSERT INTO users (email,display_name) VALUES ('ok1@x.vn','<b>x</b>')$q$);
SELECT expect_fail('tên quá ngắn', $q$INSERT INTO users (email,display_name) VALUES ('ok2@x.vn','A')$q$);
SELECT expect_fail('mã giảm giá có ký tự lạ', $q$INSERT INTO coupons (code,kind,value) VALUES ('A;DROP','fixed',1000)$q$);
SELECT expect_fail('giảm phần trăm quá 100', $q$INSERT INTO coupons (code,kind,value) VALUES ('GIAM200','percent',200)$q$);
SELECT expect_fail('buổi 1-1 quá 3 giờ', $q$INSERT INTO live_sessions (teacher_id,student_id,kind,scheduled_at,ends_at) VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','oral','2031-01-01 10:00+00','2031-01-01 14:00+00')$q$);


-- giáo án và AI
SELECT expect_fail('câu AI xuất bản khi chưa ai duyệt', $q$INSERT INTO question_versions (question_id,version_no,type,body,answer_spec,state,origin,created_by) VALUES ('00000000-0000-0000-0000-0000000000c1',9,'numeric','{}','{}','published','ai','00000000-0000-0000-0000-000000000001')$q$);
INSERT INTO question_versions (question_id,version_no,type,body,answer_spec,state,origin,created_by) VALUES ('00000000-0000-0000-0000-0000000000c1',10,'numeric','{}','{}','draft','ai','00000000-0000-0000-0000-000000000001');
INSERT INTO question_versions (question_id,version_no,type,body,answer_spec,state,origin,created_by,reviewed_by,reviewed_at) VALUES ('00000000-0000-0000-0000-0000000000c1',11,'numeric','{}','{}','published','ai','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',now());
INSERT INTO lesson_plans (id,author_id,title,grade) VALUES ('00000000-0000-0000-0000-0000000000f9','00000000-0000-0000-0000-000000000001','Axit và bazơ',9);
SELECT expect_fail('giáo án duyệt thiếu người duyệt', $q$UPDATE lesson_plans SET status='approved' WHERE id='00000000-0000-0000-0000-0000000000f9'$q$);
SELECT expect_fail('lớp ngoài khoảng', $q$INSERT INTO lesson_plans (author_id,title,grade) VALUES ('00000000-0000-0000-0000-000000000001','Giáo án',3)$q$);
INSERT INTO lesson_plan_versions (id,plan_id,version_no,sections,ai_assisted,created_by) VALUES ('00000000-0000-0000-0000-0000000000f8','00000000-0000-0000-0000-0000000000f9',1,'{"goals":"x"}',true,'00000000-0000-0000-0000-000000000001');
SELECT expect_fail('sửa phiên bản giáo án', $q$UPDATE lesson_plan_versions SET sections='{}'$q$);
SELECT expect_fail('trùng số phiên bản giáo án', $q$INSERT INTO lesson_plan_versions (plan_id,version_no,sections,created_by) VALUES ('00000000-0000-0000-0000-0000000000f9',1,'{}','00000000-0000-0000-0000-000000000001')$q$);
INSERT INTO ai_jobs (user_id,feature,prompt_version,input) VALUES ('00000000-0000-0000-0000-000000000001','lesson_plan','v14','{"grade":9}');
SELECT expect_fail('lượt AI bị chặn thiếu lý do', $q$INSERT INTO ai_jobs (user_id,feature,prompt_version,status) VALUES ('00000000-0000-0000-0000-000000000001','exam_generate','v14','blocked')$q$);
SELECT expect_fail('hạn mức âm', $q$INSERT INTO ai_daily_usage VALUES ('00000000-0000-0000-0000-000000000001',current_date,-1)$q$);
INSERT INTO r VALUES ('lượt AI nằm đúng phân vùng tháng', (SELECT count(*)=1 FROM ai_jobs) AND (SELECT count(*)=0 FROM ai_jobs_default));


-- bảng giá và chuyển khoản QR
INSERT INTO prices (product_id,amount,list_amount,created_by,reason) VALUES ('00000000-0000-0000-0000-0000000000a1',490000,590000,'00000000-0000-0000-0000-000000000001','giá mở bán');
SELECT expect_fail('hai giá cùng lúc cho một sản phẩm', $q$INSERT INTO prices (product_id,amount) VALUES ('00000000-0000-0000-0000-0000000000a1',300000)$q$);
SELECT expect_fail('sửa số tiền của giá cũ', $q$UPDATE prices SET amount=1 WHERE product_id='00000000-0000-0000-0000-0000000000a1'$q$);
SELECT expect_fail('xóa giá', $q$DELETE FROM prices$q$);
INSERT INTO r VALUES ('sản phẩm có giá thì bán được', (SELECT price=490000 FROM sellable_products WHERE id='00000000-0000-0000-0000-0000000000a1'));
UPDATE prices SET ends_at = now() + interval '1 second' WHERE product_id='00000000-0000-0000-0000-0000000000a1';
INSERT INTO products (id,type,name,status) VALUES ('00000000-0000-0000-0000-0000000000a2','document','Chưa có giá','active');
INSERT INTO r VALUES ('sản phẩm chưa có giá không nằm trong danh sách bán', (SELECT count(*)=0 FROM sellable_products WHERE id='00000000-0000-0000-0000-0000000000a2'));
SELECT expect_fail('nội dung chuyển khoản sai mẫu', $q$INSERT INTO orders (code,payer_id,subtotal,discount,total,expires_at,idempotency_key,transfer_content) VALUES ('DH-3001','00000000-0000-0000-0000-000000000002',100,0,100,now(),'k31','chuyen tien hoc phi')$q$);
SELECT expect_fail('nội dung chuyển khoản thiếu mã đơn', $q$INSERT INTO orders (code,payer_id,subtotal,discount,total,expires_at,idempotency_key,transfer_content) VALUES ('DH-3002','00000000-0000-0000-0000-000000000002',100,0,100,now(),'k32','NEON DH9999 KHOA HOA')$q$);
SELECT expect_fail('nội dung chuyển khoản quá 50 ký tự', $q$INSERT INTO orders (code,payer_id,subtotal,discount,total,expires_at,idempotency_key,transfer_content) VALUES ('DH-3003','00000000-0000-0000-0000-000000000002',100,0,100,now(),'k33','NEON DH3003 ABCDEFGHIJ ABCDEFGHIJ ABCDEFGHIJ ABCDEFGH')$q$);
INSERT INTO orders (code,payer_id,subtotal,discount,total,expires_at,idempotency_key,transfer_content) VALUES ('DH-3004','00000000-0000-0000-0000-000000000002',100,0,100,now()+interval '30 min','k34','NEON DH3004 KHOA HOA 9 NANG CAO');
SELECT expect_fail('trùng nội dung chuyển khoản', $q$INSERT INTO orders (code,payer_id,subtotal,discount,total,expires_at,idempotency_key,transfer_content) VALUES ('DH-3005','00000000-0000-0000-0000-000000000002',100,0,100,now(),'k35','NEON DH3004 KHOA HOA 9 NANG CAO')$q$);
INSERT INTO bank_accounts (id,bank_bin,bank_name,account_no,account_name,is_active) VALUES ('00000000-0000-0000-0000-0000000000b9','970436','Vietcombank','0123456789','CONG TY NEON EDU',true);
SELECT expect_fail('hai tài khoản nhận tiền cùng hoạt động', $q$INSERT INTO bank_accounts (bank_bin,bank_name,account_no,account_name,is_active) VALUES ('970415','VietinBank','9876543210','CONG TY NEON EDU',true)$q$);
SELECT expect_fail('tên chủ tài khoản có dấu', $q$INSERT INTO bank_accounts (bank_bin,bank_name,account_no,account_name) VALUES ('970415','VietinBank','9876543211','CÔNG TY NEON')$q$);
INSERT INTO bank_transactions (received_at,account_id,bank_txn_ref,amount,content) VALUES (now(),'00000000-0000-0000-0000-0000000000b9','FT001',100,'hoc phi');
SELECT expect_fail('giao dịch ngân hàng trùng mã', $q$INSERT INTO bank_transactions (received_at,account_id,bank_txn_ref,amount,content) SELECT received_at,account_id,bank_txn_ref,amount,content FROM bank_transactions LIMIT 1$q$);
SELECT expect_fail('khớp tay thiếu lý do', $q$INSERT INTO bank_transactions (received_at,account_id,bank_txn_ref,amount,content,status,matched_order_id,matched_by) VALUES (now(),'00000000-0000-0000-0000-0000000000b9','FT002',100,'x','manual','00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-000000000001')$q$);
SELECT expect_fail('đã khớp nhưng không có đơn', $q$INSERT INTO bank_transactions (received_at,account_id,bank_txn_ref,amount,content,status) VALUES (now(),'00000000-0000-0000-0000-0000000000b9','FT003',100,'x','matched')$q$);
INSERT INTO r VALUES ('giao dịch ngân hàng vào đúng phân vùng tháng', (SELECT count(*)=1 FROM bank_transactions) AND (SELECT count(*)=0 FROM bank_transactions_default));

SELECT name, CASE WHEN ok THEN 'ĐẠT' ELSE 'HỎNG' END AS kq FROM r ORDER BY ok, name;
SELECT CASE WHEN bool_and(ok) THEN 'TẤT CẢ ĐẠT' ELSE 'CÓ LỖI' END AS tong FROM r;
ROLLBACK;
