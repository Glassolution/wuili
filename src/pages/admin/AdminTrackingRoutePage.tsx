import AdminTrackingPageCurrent from "@/pages/admin/AdminTrackingPage";
import AdminTrackingPageOld from "@/pages/admin/AdminTrackingPageOld";
import { getAdminPanelStyle } from "@/lib/adminPanelStyle";

const AdminTrackingRoutePage = () => (getAdminPanelStyle() === "old" ? <AdminTrackingPageOld /> : <AdminTrackingPageCurrent />);

export default AdminTrackingRoutePage;
