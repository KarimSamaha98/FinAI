import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../features/auth/useAuth'
import { LoadingState } from '../components/Spinner'

export function ProtectedRoute() {
  const { session, loading } = useAuth()

  if (loading) {
    return <LoadingState fullscreen />
  }

  if (!session) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}
