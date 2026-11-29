CREATE INDEX IF NOT EXISTS idx_consumption_equipment_timestamp ON consumption(equipment_id,timestamp);
CREATE INDEX IF NOT EXISTS idx_alerts_business_status ON alerts(business_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_service_requests_requester ON service_requests(requester_user_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_service_requests_selected ON service_requests(selected_technician_id,status,response_deadline);
CREATE INDEX IF NOT EXISTS idx_notifications_business_created ON notifications(business_id,created_at);
CREATE INDEX IF NOT EXISTS idx_devices_business_equipment ON devices(business_id,equipment_id);
CREATE INDEX IF NOT EXISTS idx_hardware_orders_status_created ON hardware_orders(status,created_at);
CREATE INDEX IF NOT EXISTS idx_audit_log_entity_created ON audit_log(entity_type,entity_id,created_at);
