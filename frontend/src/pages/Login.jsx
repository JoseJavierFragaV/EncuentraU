
import { useState } from 'react';
import { apiRequest } from '../services/api';
import './Login.css';

function Login({ onLogin }) {
    const [correo, setCorreo] = useState('');
    const [contrasena, setContrasena] = useState('');
    const [nombre, setNombre] = useState('');
    const [apellido, setApellido] = useState('');
    const [registro, setRegistro] = useState(false);
    const [error, setError] = useState('');
    const [cargando, setCargando] = useState(false);

    const iniciarSesion = async (e) => {
        e.preventDefault();
        setError('');
        setCargando(true);

        try {
            const datos = await apiRequest(registro ? '/auth/registro' : '/auth/login', {
                method: 'POST',
                body: JSON.stringify(registro ? { nombre, apellido, correo, contrasena } : { correo, contrasena })
            });

            onLogin(datos.token, datos.usuario);

        } catch (error) {
            setError(error.message);
        } finally {
            setCargando(false);
        }
    };

    return (
        <div className="login-container">
            <div className="login-card">
                <div className="login-logo">
                    <h1>EncuentraU</h1>
                    <p>Sistema de objetos perdidos y encontrados</p>
                </div>

                <h2>{registro ? 'Crear cuenta estudiantil' : 'Iniciar sesión'}</h2>
                <p className="login-description">
                    {registro ? 'Registra tu cuenta para reportar y buscar objetos.' : 'Ingresa tus credenciales para continuar.'}
                </p>

                <form onSubmit={iniciarSesion}>
                    {registro && (
                        <>
                            <label htmlFor="cuenta-nombre">Nombre</label>
                            <input id="cuenta-nombre" autoComplete="given-name" maxLength={100} required
                                value={nombre} onChange={e => setNombre(e.target.value)} />
                            <label htmlFor="cuenta-apellido">Apellido</label>
                            <input id="cuenta-apellido" autoComplete="family-name" maxLength={100} required
                                value={apellido} onChange={e => setApellido(e.target.value)} />
                        </>
                    )}
                    <label htmlFor="cuenta-correo">Correo electrónico</label>
                    <input
                        id="cuenta-correo"
                        type="email"
                        autoComplete={registro ? 'email' : 'username'}
                        maxLength={150}
                        placeholder="Ingrese su correo"
                        value={correo}
                        onChange={(e) => setCorreo(e.target.value)}
                        required
                    />

                    <label htmlFor="cuenta-contrasena">Contraseña</label>
                    <input
                        id="cuenta-contrasena"
                        type="password"
                        autoComplete={registro ? 'new-password' : 'current-password'}
                        minLength={registro ? 8 : undefined}
                        aria-describedby={registro ? 'cuenta-ayuda' : undefined}
                        placeholder="Ingrese su contraseña"
                        value={contrasena}
                        onChange={(e) => setContrasena(e.target.value)}
                        required
                    />

                    {registro && <p className="login-ayuda" id="cuenta-ayuda">Usa al menos 8 caracteres.</p>}
                    {error && <div className="login-error" role="alert">{error}</div>}

                    <button type="submit" disabled={cargando}>
                        {cargando ? 'Procesando…' : registro ? 'Crear cuenta' : 'Ingresar'}
                    </button>
                </form>

                <button className="login-cambiar" type="button" disabled={cargando} onClick={() => {
                    setRegistro(!registro);
                    setError('');
                    setContrasena('');
                }}>
                    {registro ? 'Volver a iniciar sesión' : 'Crear cuenta estudiantil'}
                </button>
                <p className="login-footer">
                    EncuentraU © 2026
                </p>
            </div>
        </div>
    );
}

export default Login;
