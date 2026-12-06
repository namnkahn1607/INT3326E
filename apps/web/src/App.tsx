import { Navigate, Route, Routes, useLocation } from 'react-router'
import { lazy, Suspense } from 'react'
import { AdminLayout } from './layouts/AdminLayout'
import { CustomerLayout } from './layouts/CustomerLayout'
import { DriverLayout } from './layouts/DriverLayout'

import { NotFoundPage } from './components/ui/NotFoundPage'
import { LoginPage } from './features/auth/LoginPage'
import { RegisterPage } from './features/auth/RegisterPage'
import { HomeRedirect, ProtectedRoute } from './features/auth/ProtectedRoute'
import { StartupExperience } from './features/auth/StartupExperience'

// Feature Customer
import {
  CustomerCreatePage,
  CustomerNotificationsPage,
  CustomerOverviewPage,
  CustomerShipmentsPage,
  CustomerShipmentDetailPage,
} from './features/customer'
import { CustomerProfilePage } from './features/customer/CustomerProfilePage'

// Feature Admin
import { AdminAccountsPage } from './features/admin/AdminAccountsPage'
import { AdminAssignmentPage } from './features/admin/AdminAssignmentPage'
import { AdminDriversPage } from './features/admin/AdminDriversPage'
import { AdminOverviewPage } from './features/admin/AdminOverviewPage'
import { AdminShipmentsPage } from './features/admin/AdminShipmentsPage'
const AdminShipmentDetailPage = lazy(() => import('./features/admin/AdminShipmentDetailPage').then(module => ({ default: module.AdminShipmentDetailPage })))
const AdminLiveMapPage = lazy(() => import('./features/admin/AdminLiveMapPage').then(module => ({ default: module.AdminLiveMapPage })))
const AdminDriverTrustPage = lazy(() => import('./features/driver-trust/AdminDriverTrustPage').then(module => ({ default: module.AdminDriverTrustPage })))
const AdminDriverAccessPage = lazy(() => import('./features/driver-trust/AdminDriverAccessPage').then(module => ({ default: module.AdminDriverAccessPage })))

// Feature Driver
import { DriverPlaceholderPage } from './features/driver'
import { DriverGpsSession } from './features/driver/DriverGpsSession'
import { DriverShipmentDetailPage } from './features/driver/DriverShipmentDetailPage'
import { DriverHistoryPage } from './features/driver/DriverShipments'

function CustomerHistoryRedirect() {
  const { search } = useLocation()
  return <Navigate to={'/customer/shipments' + search} replace />
}

export default function App() {
  return (
    <StartupExperience><Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/" element={<HomeRedirect />} />

      {/* Cổng Khách hàng (Customer) - Tuấn phụ trách */}
      <Route path="/customer" element={<ProtectedRoute role="CUSTOMER"><CustomerLayout /></ProtectedRoute>}>
        <Route index element={<CustomerOverviewPage />} />
        <Route path="create" element={<CustomerCreatePage />} />
        <Route path="shipments" element={<CustomerShipmentsPage />} />
        <Route path="shipments/:id" element={<CustomerShipmentDetailPage />} />
        <Route path="history" element={<CustomerHistoryRedirect />} />
        <Route path="notifications" element={<CustomerNotificationsPage />} />
        <Route path="profile" element={<CustomerProfilePage />} />
        <Route path="addresses" element={<Navigate to="/customer/profile" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Cổng Quản trị & Điều phối (Admin) - Tuấn phụ trách */}
      <Route path="/admin" element={<ProtectedRoute role="ADMIN"><AdminLayout /></ProtectedRoute>}>
        <Route index element={<AdminOverviewPage />} />
        <Route path="shipments" element={<AdminShipmentsPage />} />
        <Route path="shipments/:id" element={<Suspense fallback={<p role="status">Đang mở chi tiết đơn…</p>}><AdminShipmentDetailPage /></Suspense>} />
        <Route path="assignment" element={<AdminAssignmentPage />} />
        <Route path="live-map" element={<Suspense fallback={<p role="status">Đang mở bản đồ…</p>}><AdminLiveMapPage /></Suspense>} />
        <Route path="drivers" element={<AdminDriversPage />} />
        <Route path="driver-trust" element={<Suspense fallback={<p role="status">Đang mở danh sách duyệt ảnh…</p>}><AdminDriverTrustPage /></Suspense>} />
        <Route path="drivers/:id/trust" element={<Suspense fallback={<p role="status">Đang mở hồ sơ tài xế…</p>}><AdminDriverAccessPage /></Suspense>} />
        <Route path="accounts" element={<AdminAccountsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Khung tối thiểu Cổng Tài xế (Driver) - Thành viên 4 phụ trách */}
      <Route path="/driver" element={<ProtectedRoute role="DRIVER"><DriverGpsSession /></ProtectedRoute>}>
        <Route element={<DriverLayout />}>
          <Route index element={<DriverPlaceholderPage />} />
          <Route path="history" element={<DriverHistoryPage />} />
          <Route path="shipments/:id" element={<DriverShipmentDetailPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      {/* Trang 404 chung */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes></StartupExperience>
  )
}
