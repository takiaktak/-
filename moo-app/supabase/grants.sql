-- หมูหยองแอป: สิทธิ์ให้เว็บอ่าน/เขียนตาราง (กฎ Row Level Security ยังคุมว่าแต่ละคนเห็นแถวไหน)
grant usage on schema public to anon, authenticated;
grant select on settings to anon, authenticated;
grant insert, update, delete on settings to authenticated;
grant select, update on profiles to authenticated;
grant select on payments, lookups to authenticated;
grant select, insert on audit_log to authenticated;
grant usage on sequence audit_log_id_seq to authenticated;
grant execute on function is_admin(), is_owner(), set_my_name(text), use_lookup(), delete_me() to authenticated;
