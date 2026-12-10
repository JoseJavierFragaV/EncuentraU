
import { useState } from 'react';
import Login from './pages/Login';
import Categorias from './pages/Categorias';
import Ubicaciones from './pages/Ubicaciones';
import Eventos from './pages/Eventos';
import Usuarios from './pages/Usuarios';
import Reportes from './pages/Reportes';
import PortalEstudiante from './pages/PortalEstudiante';
import Coincidencias from './pages/Coincidencias';
import Dashboard from './pages/Dashboard';
import './App.css';

function App() {
    const [usuario, setUsuario] = useState(
        JSON.parse(localStorage.getItem('usuario')) || null
    );

    const [token, setToken] = useState(
        localStorage.getItem('token') || null
    );

    const [seccion, setSeccion] = useState('Inicio');

    const manejarLogin = (nuevoToken, datosUsuario) => {
        localStorage.setItem('token', nuevoToken);
        localStorage.setItem('usuario', JSON.stringify(datosUsuario));
        setToken(nuevoToken);
        setUsuario(datosUsuario);
    };

    const cerrarSesion = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('usuario');
        setToken(null);
        setUsuario(null);
    };

    const actualizarPerfil = datosUsuario => {
        localStorage.setItem('usuario', JSON.stringify(datosUsuario));
        setUsuario(datosUsuario);
    };

    const opciones = [
        'Inicio',
        'Categorías',
        'Ubicaciones',
        'Eventos',
        'Usuarios',
        'Reportes',
        'Coincidencias'
    ];

    if (!token || !usuario) {
        return <Login onLogin={manejarLogin} />;
    }

    if (usuario.rol !== 'ADMIN') {
        return (
            <PortalEstudiante
                token={token}
                usuario={usuario}
                onCerrarSesion={cerrarSesion}
                onActualizarPerfil={actualizarPerfil}
            />
        );
    }

    return (
        <div className="admin-container">
            <aside className="sidebar">
                <div className="sidebar-logo">
                    <h2>EncuentraU</h2>
                    <span>Gestión del campus</span>
                </div>

                <nav aria-label="Panel administrativo">
                    {opciones.map((opcion) => (
                        <button
                            key={opcion}
                            className={seccion === opcion ? 'menu-activo' : ''}
                            aria-current={seccion === opcion ? 'page' : undefined}
                            onClick={() => setSeccion(opcion)}
                        >
                            <span>{opcion}</span>
                        </button>
                    ))}
                </nav>

                <button className="btn-salir" onClick={cerrarSesion}>
                    Cerrar sesión
                </button>
            </aside>

            <main className="admin-main">
                <header className="admin-header">
                    <div>
                        <h2>{seccion}</h2>
                        <p>Panel de administración de EncuentraU</p>
                    </div>

                    <div className="admin-user">
                        <div className="user-avatar">
                            {usuario.nombre.charAt(0)}
                        </div>
                        <div>
                            <strong>
                                {usuario.nombre} {usuario.apellido}
                            </strong>
                            <span>Administrador</span>
                        </div>
                    </div>
                </header>

                <section className="admin-content">
                    {seccion === 'Inicio' ? (
                        <Dashboard token={token} onSeccion={setSeccion} />
                    ) : seccion === 'Categorías' ? (
                        <Categorias token={token} />
                    ) : seccion === 'Ubicaciones' ? (
                        <Ubicaciones token={token} />
                    ) : seccion === 'Eventos' ? (
                        <Eventos token={token} />
                    ) : seccion === 'Usuarios' ? (
                        <Usuarios token={token} />
                    ) : seccion === 'Reportes' ? (
                        <Reportes token={token} onVerCoincidencias={() => setSeccion('Coincidencias')} />
                    ) : seccion === 'Coincidencias' ? (
                        <Coincidencias token={token} />
                    ) : null}
                </section>
            </main>
        </div>
    );
}

export default App;
