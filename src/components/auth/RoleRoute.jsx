import { Navigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';

export function RoleRoute({ allowedRoles, children }) {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--ground)] text-[0.9rem] text-[var(--mute)]">
        Loading workspace…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={`/${user.role}`} replace />;
  }

  return children;
}
