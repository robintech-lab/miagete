// 自動生成ファイル（tools/build_sql.py）。手で編集しないこと。正本は sql/03_dml_business.sql
window.SQL_BUSINESS = {
 "A01": [
  {
   "sql": "SELECT admin_id, login_id, admin_name\n  FROM t_admin\n WHERE login_id = :login_id AND password_hash = :password_hash AND del_flg = 0",
   "params": [
    "login_id",
    "password_hash"
   ]
  }
 ],
 "A02": [
  {
   "sql": "SELECT st.staff_id, st.login_id, st.staff_name, st.staff_role, s.store_id, s.store_cd, s.store_name\n  FROM t_staff st\n  JOIN t_store s ON s.store_id = st.store_id\n WHERE st.login_id = :login_id AND st.password_hash = :password_hash\n   AND st.status = 'ACTIVE' AND st.del_flg = 0\n   AND s.status  = 'OPEN'   AND s.del_flg  = 0\n   AND st.login_fail_cnt < (SELECT CAST(setting_value AS INTEGER) FROM m_setting WHERE setting_key = 'LOGIN_LOCK_COUNT')",
   "params": [
    "login_id",
    "password_hash"
   ]
  }
 ],
 "A03": [
  {
   "sql": "UPDATE t_staff SET last_login_at = datetime('now','localtime'), login_fail_cnt = 0 WHERE staff_id = :staff_id",
   "params": [
    "staff_id"
   ]
  }
 ],
 "A04": [
  {
   "sql": "SELECT contract_id, phone_no, status, pin_fail_cnt, version\n  FROM t_contract\n WHERE phone_no = :phone_no AND pin_hash = :pin_hash\n   AND status = 'ACTIVE'\n   AND pin_fail_cnt < (SELECT CAST(setting_value AS INTEGER) FROM m_setting WHERE setting_key = 'PIN_LOCK_COUNT')",
   "params": [
    "phone_no",
    "pin_hash"
   ]
  }
 ],
 "A05": [
  {
   "sql": "UPDATE t_contract SET pin_fail_cnt = pin_fail_cnt + 1 WHERE phone_no = :phone_no",
   "params": [
    "phone_no"
   ]
  },
  {
   "sql": "UPDATE t_contract SET pin_fail_cnt = 0 WHERE contract_id = :contract_id",
   "params": [
    "contract_id"
   ]
  }
 ],
 "A06": [
  {
   "sql": "INSERT INTO t_operation_log (actor_type, actor_id, action, target, message)\nVALUES (:actor_type, :actor_id, :action, :target, :message)",
   "params": [
    "actor_type",
    "actor_id",
    "action",
    "target",
    "message"
   ]
  }
 ],
 "A07": [
  {
   "sql": "UPDATE t_staff SET login_fail_cnt = login_fail_cnt + 1 WHERE login_id = :login_id AND del_flg = 0",
   "params": [
    "login_id"
   ]
  }
 ],
 "A08": [
  {
   "sql": "SELECT st.staff_id, st.status AS staff_status, s.status AS store_status, s.del_flg AS store_del_flg,\n       st.login_fail_cnt,\n       CASE WHEN st.password_hash = :password_hash THEN 1 ELSE 0 END AS pw_ok,\n       (SELECT CAST(setting_value AS INTEGER) FROM m_setting WHERE setting_key = 'LOGIN_LOCK_COUNT') AS lock_count\n  FROM t_staff st\n  JOIN t_store s ON s.store_id = st.store_id\n WHERE st.login_id = :login_id AND st.del_flg = 0",
   "params": [
    "password_hash",
    "login_id"
   ]
  }
 ],
 "A09": [
  {
   "sql": "SELECT contract_id, status, pin_fail_cnt,\n       CASE WHEN pin_hash = :pin_hash THEN 1 ELSE 0 END AS pin_ok,\n       (SELECT CAST(setting_value AS INTEGER) FROM m_setting WHERE setting_key = 'PIN_LOCK_COUNT') AS lock_count\n  FROM t_contract\n WHERE phone_no = :phone_no",
   "params": [
    "pin_hash",
    "phone_no"
   ]
  }
 ],
 "A10": [
  {
   "sql": "SELECT COUNT(*) AS n FROM t_admin\n WHERE admin_id = :admin_id AND login_id = :login_id AND del_flg = 0",
   "params": [
    "admin_id",
    "login_id"
   ]
  },
  {
   "sql": "SELECT COUNT(*) AS n\n  FROM t_staff st\n  JOIN t_store s ON s.store_id = st.store_id\n WHERE st.staff_id = :staff_id AND st.login_id = :login_id\n   AND st.status = 'ACTIVE' AND st.del_flg = 0\n   AND s.status  = 'OPEN'   AND s.del_flg  = 0",
   "params": [
    "staff_id",
    "login_id"
   ]
  }
 ],
 "B01": [
  {
   "sql": "SELECT d.device_cd, d.device_name, d.maker, MIN(s.price) AS min_price\n  FROM m_device d\n  JOIN m_device_storage s ON s.device_cd = d.device_cd\n WHERE d.category_cd = :category_cd AND d.del_flg = 0\n   AND (d.sale_to IS NULL OR d.sale_to >= date('now','localtime'))\n GROUP BY d.device_cd, d.device_name, d.maker\n ORDER BY d.sort_no",
   "params": [
    "category_cd"
   ]
  }
 ],
 "B02": [
  {
   "sql": "SELECT color_cd, color_name FROM m_device_color WHERE device_cd = :device_cd ORDER BY sort_no",
   "params": [
    "device_cd"
   ]
  },
  {
   "sql": "SELECT storage_cd, storage_name, price FROM m_device_storage WHERE device_cd = :device_cd ORDER BY sort_no",
   "params": [
    "device_cd"
   ]
  }
 ],
 "B03": [
  {
   "sql": "SELECT p.plan_cd, p.plan_name, p.data_cap, p.monthly_fee, p.description\n  FROM m_plan p\n  JOIN m_device_category c ON c.plan_type = p.plan_type\n WHERE c.category_cd = :category_cd AND p.del_flg = 0\n ORDER BY p.sort_no",
   "params": [
    "category_cd"
   ]
  }
 ],
 "B04": [
  {
   "sql": "SELECT o.option_cd, o.option_name, o.monthly_fee\n  FROM m_option_service o\n  JOIN m_option_category oc ON oc.option_cd = o.option_cd\n WHERE oc.category_cd = :category_cd AND o.del_flg = 0\n ORDER BY o.sort_no",
   "params": [
    "category_cd"
   ]
  }
 ],
 "B05": [
  {
   "sql": "SELECT a.accessory_cd, a.accessory_name, a.price\n  FROM m_accessory a\n  JOIN m_accessory_category ac ON ac.accessory_cd = a.accessory_cd\n WHERE ac.category_cd = :category_cd AND a.del_flg = 0\n ORDER BY a.sort_no",
   "params": [
    "category_cd"
   ]
  }
 ],
 "B06": [
  {
   "sql": "SELECT code, code_name FROM m_code WHERE code_type = :code_type AND del_flg = 0 ORDER BY sort_no",
   "params": [
    "code_type"
   ]
  }
 ],
 "B07": [
  {
   "sql": "SELECT setting_key, setting_value FROM m_setting ORDER BY setting_key",
   "params": []
  }
 ],
 "B08": [
  {
   "sql": "SELECT category_cd, category_name, plan_type, dual_ok FROM m_device_category ORDER BY sort_no",
   "params": []
  }
 ],
 "C01": [
  {
   "sql": "SELECT COUNT(*) AS used FROM t_contract WHERE phone_no = :phone_no",
   "params": [
    "phone_no"
   ]
  }
 ],
 "C02": [
  {
   "sql": "SELECT strftime('%Y%m%d','now','localtime') || '-' ||\n       printf('%06d', COALESCE(MAX(CAST(substr(order_no, 10) AS INTEGER)), 0) + 1) AS next_order_no\n  FROM t_order\n WHERE order_no LIKE strftime('%Y%m%d','now','localtime') || '-%'",
   "params": []
  }
 ],
 "C03": [
  {
   "sql": "INSERT INTO t_contract (phone_no, pin_hash, category_cd, plan_cd, service_type, store_id, staff_id, created_by, updated_by)\nVALUES (:phone_no, :pin_hash, :category_cd, :plan_cd, :service_type, :store_id, :staff_id, :operator, :operator)",
   "params": [
    "phone_no",
    "pin_hash",
    "category_cd",
    "plan_cd",
    "service_type",
    "store_id",
    "staff_id",
    "operator"
   ]
  },
  {
   "sql": "INSERT INTO t_contractor (contract_id, name, kana, birth_date, gender, zip, address, tel, email, id_doc_type)\nVALUES (:contract_id, :c_name, :c_kana, :c_birth, :c_gender, :c_zip, :c_address, :c_tel, :c_email, :c_id_doc)",
   "params": [
    "contract_id",
    "c_name",
    "c_kana",
    "c_birth",
    "c_gender",
    "c_zip",
    "c_address",
    "c_tel",
    "c_email",
    "c_id_doc"
   ]
  },
  {
   "sql": "INSERT INTO t_line_user (contract_id, same_flg, name, kana, birth_date, relation)\nVALUES (:contract_id, :same_flg, :u_name, :u_kana, :u_birth, :u_relation)",
   "params": [
    "contract_id",
    "same_flg",
    "u_name",
    "u_kana",
    "u_birth",
    "u_relation"
   ]
  },
  {
   "sql": "INSERT INTO t_billing (contract_id, same_flg, name, kana, zip, address, tel)\nVALUES (:contract_id, :b_same_flg, :b_name, :b_kana, :b_zip, :b_address, :b_tel)",
   "params": [
    "contract_id",
    "b_same_flg",
    "b_name",
    "b_kana",
    "b_zip",
    "b_address",
    "b_tel"
   ]
  },
  {
   "sql": "INSERT INTO t_contract_device (contract_id, device_cd, color_cd, storage_cd, device_price, installment_times)\nSELECT :contract_id, device_cd, :color_cd, storage_cd, price,\n       (SELECT CAST(setting_value AS INTEGER) FROM m_setting WHERE setting_key = 'INSTALLMENT_TIMES')\n  FROM m_device_storage WHERE device_cd = :device_cd AND storage_cd = :storage_cd",
   "params": [
    "contract_id",
    "color_cd",
    "device_cd",
    "storage_cd"
   ]
  },
  {
   "sql": "INSERT INTO t_contract_option (contract_id, option_cd) VALUES (:contract_id, :option_cd)",
   "params": [
    "contract_id",
    "option_cd"
   ]
  },
  {
   "sql": "INSERT INTO t_contract_accessory (contract_id, accessory_cd, qty) VALUES (:contract_id, :accessory_cd, :qty)",
   "params": [
    "contract_id",
    "accessory_cd",
    "qty"
   ]
  },
  {
   "sql": "INSERT INTO t_order (order_no, order_type, contract_id, store_id, staff_id, admin_id,\n                     device_amount, accessory_amount, fee_amount, monthly_amount)\nVALUES (:order_no, 'NEW', :contract_id, :store_id, :staff_id, :admin_id,\n        :device_amount, :accessory_amount, :fee_amount, :monthly_amount)",
   "params": [
    "order_no",
    "contract_id",
    "store_id",
    "staff_id",
    "admin_id",
    "device_amount",
    "accessory_amount",
    "fee_amount",
    "monthly_amount"
   ]
  },
  {
   "sql": "UPDATE t_contract_device SET order_id = :order_id WHERE contract_id = :contract_id AND end_date IS NULL",
   "params": [
    "order_id",
    "contract_id"
   ]
  }
 ],
 "D01": [
  {
   "sql": "SELECT * FROM v_contract_summary WHERE contract_id = :contract_id",
   "params": [
    "contract_id"
   ]
  }
 ],
 "D02": [
  {
   "sql": "SELECT cr.*, u.same_flg, u.name AS u_name, u.kana AS u_kana, u.birth_date AS u_birth, u.relation AS u_relation,\n       b.same_flg AS b_same_flg, b.name AS b_name, b.kana AS b_kana, b.zip AS b_zip, b.address AS b_address, b.tel AS b_tel\n  FROM t_contractor cr\n  JOIN t_line_user u ON u.contract_id = cr.contract_id\n  JOIN t_billing   b ON b.contract_id = cr.contract_id\n WHERE cr.contract_id = :contract_id",
   "params": [
    "contract_id"
   ]
  }
 ],
 "D03": [
  {
   "sql": "SELECT co.option_cd, o.option_name, o.monthly_fee\n  FROM t_contract_option co JOIN m_option_service o ON o.option_cd = co.option_cd\n WHERE co.contract_id = :contract_id ORDER BY o.sort_no",
   "params": [
    "contract_id"
   ]
  },
  {
   "sql": "SELECT ca.accessory_cd, a.accessory_name, ca.qty, a.price\n  FROM t_contract_accessory ca JOIN m_accessory a ON a.accessory_cd = ca.accessory_cd\n WHERE ca.contract_id = :contract_id ORDER BY a.sort_no",
   "params": [
    "contract_id"
   ]
  }
 ],
 "D04": [
  {
   "sql": "SELECT pin_fail_cnt,\n       (SELECT CAST(setting_value AS INTEGER) FROM m_setting WHERE setting_key = 'PIN_LOCK_COUNT') AS lock_count\n  FROM t_contract WHERE contract_id = :contract_id",
   "params": [
    "contract_id"
   ]
  },
  {
   "sql": "UPDATE t_contract SET pin_fail_cnt = 0 WHERE contract_id = :contract_id",
   "params": [
    "contract_id"
   ]
  }
 ],
 "E01": [
  {
   "sql": "UPDATE t_contract\n   SET category_cd = :category_cd, plan_cd = :plan_cd, service_type = :service_type,\n       version = version + 1, updated_at = datetime('now','localtime'), updated_by = :operator\n WHERE contract_id = :contract_id AND version = :version\n   AND :plan_cd IN (SELECT p.plan_cd FROM m_plan p\n                      JOIN m_device_category c ON c.plan_type = p.plan_type\n                     WHERE c.category_cd = :category_cd)\n   AND (:service_type = 'SINGLE'\n        OR (SELECT dual_ok FROM m_device_category WHERE category_cd = :category_cd) = 1)",
   "params": [
    "category_cd",
    "plan_cd",
    "service_type",
    "operator",
    "contract_id",
    "version"
   ]
  }
 ],
 "E02": [
  {
   "sql": "UPDATE t_contract_device SET end_date = date('now','localtime')\n WHERE contract_id = :contract_id AND end_date IS NULL",
   "params": [
    "contract_id"
   ]
  },
  {
   "sql": "INSERT INTO t_contract_device (contract_id, device_cd, color_cd, storage_cd, device_price, installment_times)\nSELECT :contract_id, device_cd, :color_cd, storage_cd, price,\n       (SELECT CAST(setting_value AS INTEGER) FROM m_setting WHERE setting_key = 'INSTALLMENT_TIMES')\n  FROM m_device_storage WHERE device_cd = :device_cd AND storage_cd = :storage_cd",
   "params": [
    "contract_id",
    "color_cd",
    "device_cd",
    "storage_cd"
   ]
  }
 ],
 "E03": [
  {
   "sql": "DELETE FROM t_contract_option\n WHERE contract_id = :contract_id\n   AND option_cd NOT IN (SELECT option_cd FROM m_option_category WHERE category_cd = :category_cd)",
   "params": [
    "contract_id",
    "category_cd"
   ]
  },
  {
   "sql": "DELETE FROM t_contract_accessory\n WHERE contract_id = :contract_id\n   AND accessory_cd NOT IN (SELECT accessory_cd FROM m_accessory_category WHERE category_cd = :category_cd)",
   "params": [
    "contract_id",
    "category_cd"
   ]
  }
 ],
 "E04": [
  {
   "sql": "DELETE FROM t_contract_option WHERE contract_id = :contract_id",
   "params": [
    "contract_id"
   ]
  },
  {
   "sql": "INSERT INTO t_contract_option (contract_id, option_cd) VALUES (:contract_id, :option_cd)",
   "params": [
    "contract_id",
    "option_cd"
   ]
  }
 ],
 "E05": [
  {
   "sql": "UPDATE t_line_user\n   SET same_flg = :same_flg, name = :u_name, kana = :u_kana, birth_date = :u_birth, relation = :u_relation,\n       updated_at = datetime('now','localtime')\n WHERE contract_id = :contract_id",
   "params": [
    "same_flg",
    "u_name",
    "u_kana",
    "u_birth",
    "u_relation",
    "contract_id"
   ]
  }
 ],
 "E06": [
  {
   "sql": "INSERT INTO t_order (order_no, order_type, contract_id, store_id, staff_id, admin_id,\n                     device_amount, accessory_amount, fee_amount, monthly_amount)\nVALUES (:order_no, 'KIHEN', :contract_id, :store_id, :staff_id, :admin_id,\n        :device_amount, 0, :fee_amount, :monthly_amount)",
   "params": [
    "order_no",
    "contract_id",
    "store_id",
    "staff_id",
    "admin_id",
    "device_amount",
    "fee_amount",
    "monthly_amount"
   ]
  },
  {
   "sql": "INSERT INTO t_order_detail (order_id, seq, item_name, before_value, after_value)\nVALUES (:order_id, :seq, :item_name, :before_value, :after_value)",
   "params": [
    "order_id",
    "seq",
    "item_name",
    "before_value",
    "after_value"
   ]
  }
 ],
 "F01": [
  {
   "sql": "UPDATE t_contract\n   SET plan_cd = :plan_cd, version = version + 1,\n       updated_at = datetime('now','localtime'), updated_by = :operator\n WHERE contract_id = :contract_id AND version = :version\n   AND :plan_cd IN (SELECT p.plan_cd FROM m_plan p\n                      JOIN m_device_category c ON c.plan_type = p.plan_type\n                     WHERE c.category_cd = t_contract.category_cd)",
   "params": [
    "plan_cd",
    "operator",
    "contract_id",
    "version"
   ]
  }
 ],
 "F02": [
  {
   "sql": "DELETE FROM t_contract_option WHERE contract_id = :contract_id",
   "params": [
    "contract_id"
   ]
  },
  {
   "sql": "INSERT INTO t_contract_option (contract_id, option_cd) VALUES (:contract_id, :option_cd)",
   "params": [
    "contract_id",
    "option_cd"
   ]
  }
 ],
 "F03": [
  {
   "sql": "INSERT INTO t_contract_accessory (contract_id, accessory_cd, qty) VALUES (:contract_id, :accessory_cd, :qty)\nON CONFLICT (contract_id, accessory_cd) DO UPDATE SET qty = excluded.qty",
   "params": [
    "contract_id",
    "accessory_cd",
    "qty"
   ]
  },
  {
   "sql": "DELETE FROM t_contract_accessory WHERE contract_id = :contract_id AND accessory_cd = :accessory_cd_zero",
   "params": [
    "contract_id",
    "accessory_cd_zero"
   ]
  }
 ],
 "F04": [
  {
   "sql": "INSERT INTO t_order (order_no, order_type, contract_id, store_id, staff_id, admin_id,\n                     device_amount, accessory_amount, fee_amount, monthly_amount)\nVALUES (:order_no, 'OPTION', :contract_id, :store_id, :staff_id, :admin_id,\n        0, :accessory_amount, :fee_amount, :monthly_amount)",
   "params": [
    "order_no",
    "contract_id",
    "store_id",
    "staff_id",
    "admin_id",
    "accessory_amount",
    "fee_amount",
    "monthly_amount"
   ]
  },
  {
   "sql": "INSERT INTO t_order_detail (order_id, seq, item_name, before_value, after_value)\nVALUES (:order_id, :seq, :item_name, :before_value, :after_value)",
   "params": [
    "order_id",
    "seq",
    "item_name",
    "before_value",
    "after_value"
   ]
  }
 ],
 "G01": [
  {
   "sql": "SELECT s.store_id, s.store_cd, s.store_name, s.pref, s.address, s.tel, s.status,\n       (SELECT COUNT(*) FROM t_staff t WHERE t.store_id = s.store_id AND t.del_flg = 0) AS staff_cnt,\n       (SELECT COUNT(*) FROM t_contract c WHERE c.store_id = s.store_id) AS contract_cnt\n  FROM t_store s\n WHERE s.del_flg = 0\n   AND (:keyword IS NULL OR s.store_cd || s.store_name || s.pref || s.address LIKE '%' || :keyword || '%')\n ORDER BY s.store_cd\n LIMIT 20 OFFSET (:page - 1) * 20",
   "params": [
    "keyword",
    "page"
   ]
  }
 ],
 "G06": [
  {
   "sql": "SELECT COUNT(*) AS total\n  FROM t_store s\n WHERE s.del_flg = 0\n   AND (:keyword IS NULL OR s.store_cd || s.store_name || s.pref || s.address LIKE '%' || :keyword || '%')",
   "params": [
    "keyword"
   ]
  }
 ],
 "G07": [
  {
   "sql": "SELECT s.store_id, s.store_cd, s.store_name, s.status,\n       (SELECT COUNT(*) FROM t_staff t WHERE t.store_id = s.store_id AND t.del_flg = 0) AS staff_cnt\n  FROM t_store s\n WHERE s.del_flg = 0\n ORDER BY s.store_cd",
   "params": []
  }
 ],
 "G02": [
  {
   "sql": "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 999)\nSELECT printf('T%03d', MIN(i)) AS next_store_cd\n  FROM n WHERE printf('T%03d', i) NOT IN (SELECT store_cd FROM t_store)",
   "params": []
  }
 ],
 "G03": [
  {
   "sql": "INSERT INTO t_store (store_cd, store_name, pref, address, tel, status, created_by, updated_by)\nVALUES (:store_cd, :store_name, :pref, :address, :tel, :status, :operator, :operator)",
   "params": [
    "store_cd",
    "store_name",
    "pref",
    "address",
    "tel",
    "status",
    "operator"
   ]
  }
 ],
 "G04": [
  {
   "sql": "UPDATE t_store\n   SET store_name = :store_name, pref = :pref, address = :address, tel = :tel, status = :status,\n       updated_at = datetime('now','localtime'), updated_by = :operator\n WHERE store_id = :store_id AND del_flg = 0",
   "params": [
    "store_name",
    "pref",
    "address",
    "tel",
    "status",
    "operator",
    "store_id"
   ]
  }
 ],
 "G05": [
  {
   "sql": "UPDATE t_store SET del_flg = 1, status = 'CLOSED', updated_at = datetime('now','localtime'), updated_by = :operator\n WHERE store_id = :store_id",
   "params": [
    "operator",
    "store_id"
   ]
  }
 ],
 "H01": [
  {
   "sql": "SELECT staff_id, login_id, staff_name, staff_kana, staff_role, status, last_login_at, login_fail_cnt,\n       (SELECT CAST(setting_value AS INTEGER) FROM m_setting WHERE setting_key = 'LOGIN_LOCK_COUNT') AS lock_count\n  FROM t_staff WHERE store_id = :store_id AND del_flg = 0 ORDER BY login_id",
   "params": [
    "store_id"
   ]
  }
 ],
 "H02": [
  {
   "sql": "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 99)\nSELECT printf('S%s%02d', substr(s.store_cd, 2), MIN(n.i)) AS next_login_id\n  FROM t_store s, n\n WHERE s.store_id = :store_id\n   AND printf('S%s%02d', substr(s.store_cd, 2), n.i) NOT IN (SELECT login_id FROM t_staff)",
   "params": [
    "store_id"
   ]
  }
 ],
 "H03": [
  {
   "sql": "INSERT INTO t_staff (login_id, store_id, staff_name, staff_kana, staff_role, password_hash, status, created_by, updated_by)\nVALUES (:login_id, :store_id, :staff_name, :staff_kana, :staff_role, :password_hash, :status, :operator, :operator)",
   "params": [
    "login_id",
    "store_id",
    "staff_name",
    "staff_kana",
    "staff_role",
    "password_hash",
    "status",
    "operator"
   ]
  }
 ],
 "H04": [
  {
   "sql": "UPDATE t_staff\n   SET staff_name = :staff_name, staff_kana = :staff_kana, staff_role = :staff_role, status = :status,\n       password_hash = COALESCE(:password_hash, password_hash),\n       updated_at = datetime('now','localtime'), updated_by = :operator\n WHERE staff_id = :staff_id AND del_flg = 0",
   "params": [
    "staff_name",
    "staff_kana",
    "staff_role",
    "status",
    "password_hash",
    "operator",
    "staff_id"
   ]
  }
 ],
 "H05": [
  {
   "sql": "UPDATE t_staff SET password_hash = '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4',\n       login_fail_cnt = 0, updated_at = datetime('now','localtime'), updated_by = :operator\n WHERE staff_id = :staff_id",
   "params": [
    "operator",
    "staff_id"
   ]
  }
 ],
 "H06": [
  {
   "sql": "UPDATE t_staff SET del_flg = 1, status = 'INACTIVE', updated_at = datetime('now','localtime'), updated_by = :operator\n WHERE staff_id = :staff_id",
   "params": [
    "operator",
    "staff_id"
   ]
  }
 ],
 "I01": [
  {
   "sql": "SELECT contract_id, phone_no, contractor_name, contractor_kana, device_name, plan_name,\n       store_id, store_name, status, updated_at\n  FROM v_contract_summary\n WHERE (:keyword IS NULL OR phone_no LIKE '%' || :keyword || '%'\n        OR replace(replace(contractor_name, ' ', ''), '　', '') LIKE '%' || :keyword || '%'\n        OR replace(replace(contractor_kana, ' ', ''), '　', '') LIKE '%' || :keyword || '%')\n   AND (:store_id IS NULL OR COALESCE(store_id, 0) = :store_id)\n ORDER BY updated_at DESC, contract_id DESC\n LIMIT 50 OFFSET (:page - 1) * 50",
   "params": [
    "keyword",
    "store_id",
    "page"
   ]
  }
 ],
 "I02": [
  {
   "sql": "SELECT o.order_no, o.order_type, o.order_at,\n       COALESCE(st.staff_name, '管理者') AS operator_name, COALESCE(s.store_name, '本部') AS store_name,\n       d.seq, d.item_name, d.before_value, d.after_value\n  FROM t_order o\n  LEFT JOIN t_order_detail d ON d.order_id = o.order_id\n  LEFT JOIN t_staff st ON st.staff_id = o.staff_id\n  LEFT JOIN t_store s  ON s.store_id  = o.store_id\n WHERE o.contract_id = :contract_id\n ORDER BY o.order_at DESC, o.order_id DESC, d.seq",
   "params": [
    "contract_id"
   ]
  }
 ],
 "I04": [
  {
   "sql": "SELECT COUNT(*) AS total\n  FROM v_contract_summary\n WHERE (:keyword IS NULL OR phone_no LIKE '%' || :keyword || '%'\n        OR replace(replace(contractor_name, ' ', ''), '　', '') LIKE '%' || :keyword || '%'\n        OR replace(replace(contractor_kana, ' ', ''), '　', '') LIKE '%' || :keyword || '%')\n   AND (:store_id IS NULL OR COALESCE(store_id, 0) = :store_id)",
   "params": [
    "keyword",
    "store_id"
   ]
  }
 ],
 "I03": [
  {
   "sql": "SELECT COUNT(*) AS today_orders\n  FROM t_order\n WHERE date(order_at) = date('now','localtime')\n   AND (:store_id IS NULL OR store_id = :store_id)",
   "params": [
    "store_id"
   ]
  }
 ]
};
