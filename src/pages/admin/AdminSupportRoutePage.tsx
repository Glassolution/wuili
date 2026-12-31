import AdminSupportPageCurrent from "@/pages/admin/AdminSupportPage";
import AdminSupportPageOld from "@/pages/admin/AdminSupportPageOld";
import { getAdminPanelStyle } from "@/lib/adminPanelStyle";

const AdminSupportRoutePage = () => (getAdminPanelStyle() === "old" ? <AdminSupportPageOld /> : <AdminSupportPageCurrent />);

export default AdminSupportRoutePage;
