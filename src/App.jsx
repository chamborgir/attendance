import { createContext, useContext, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, NavLink } from 'react-router-dom';
import { supabase } from './supabase';
import Auth from './pages/Auth.jsx';
import Ticket from './pages/Ticket.jsx';
import Scanner from './pages/Scanner.jsx';
import Admin from './pages/Admin.jsx';

const HOME = { participant: '/ticket', staff: '/scan', admin: '/admin' };
const AuthCtx = createContext({ loading: true, profile: null });
export const useAuth = () => useContext(AuthCtx);

function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, profile: null });

  useEffect(() => {
    const load = async (session) => {
      if (!session) return setState({ loading: false, profile: null });
      const { data } = await supabase
        .from('profiles').select('*').eq('id', session.user.id).single();
      setState({ loading: false, profile: data });
    };
    // setTimeout avoids calling Supabase inside its own auth callback
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      setTimeout(() => load(session), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthCtx.Provider value={state}>{children}</AuthCtx.Provider>;
}

function Guard({ roles, children }) {
  const { loading, profile } = useAuth();
  if (loading) return <p className="muted center pad">Loading…</p>;
  if (!profile) return <Navigate to="/" replace />;
  if (!roles.includes(profile.role)) return <Navigate to={HOME[profile.role]} replace />;
  return children;
}

function Header() {
  const { profile } = useAuth();
  if (!profile) return null;
  const { role } = profile;
  return (
    <header className="bar">
      <strong>Event Attendance</strong>
      <nav>
        {role === 'participant' && <NavLink to="/ticket">My ticket</NavLink>}
        {role !== 'participant' && <NavLink to="/scan">Scan</NavLink>}
        {role === 'admin' && <NavLink to="/admin">Dashboard</NavLink>}
        <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </nav>
    </header>
  );
}

function Home() {
  const { loading, profile } = useAuth();
  if (loading) return <p className="muted center pad">Loading…</p>;
  if (profile) return <Navigate to={HOME[profile.role]} replace />;
  return <Auth />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Header />
        <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/ticket" element={<Guard roles={['participant']}><Ticket /></Guard>} />
            <Route path="/scan" element={<Guard roles={['staff', 'admin']}><Scanner /></Guard>} />
            <Route path="/admin" element={<Guard roles={['admin']}><Admin /></Guard>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </BrowserRouter>
    </AuthProvider>
  );
}
