import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './Navbar.css';

const Navbar = () => {
  const { user, logout } = useAuth();

  return (
    <nav className="navbar">
      <div className="nav-inner">
        <Link to="/dashboard" className="nav-logo">
          <span className="logo-bracket">[</span>
          <span className="logo-text">TASK</span>
          <span className="logo-accent">AI</span>
          <span className="logo-bracket">]</span>
        </Link>

        <div className="nav-right">
          <span className="nav-user mono">{user?.username}</span>
          <button className="nav-logout" onClick={logout}>Sign out</button>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
