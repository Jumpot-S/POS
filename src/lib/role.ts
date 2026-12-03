// null = เวอร์ชันเครื่องเดียว (ใช้ PIN ตามการตั้งค่า) / โหมด LAN กำหนดตามผู้ใช้ที่ล็อกอิน
export const session: { role: 'owner' | 'staff' | null; name: string; logout?: () => void } = { role: null, name: '' }
export const isStaff = () => session.role === 'staff'
