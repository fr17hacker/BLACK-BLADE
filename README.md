# BLACK BLADE

Aplicación web inicial para barbería, manicura y servicios de belleza. Usa Node.js, Express y SQLite; no requiere servicios de pago.

## Requisitos
- Node.js 20 o superior
- npm

## Instalación local
```bash
npm install
```

Genera un hash para la contraseña del administrador:
```bash
node -e "console.log(require('bcryptjs').hashSync('TU_CONTRASEÑA_SEGURA', 12))"
```

Configura las variables de entorno antes de iniciar:
- `SESSION_SECRET`: secreto aleatorio largo.
- `ADMIN_PASSWORD_HASH`: hash bcrypt generado arriba.
- `ADMIN_USERNAME`: usuario de administración (por defecto `admin`).
- `DATA_DIR`: directorio persistente para SQLite (opcional).

Ejemplo PowerShell:
```powershell
$env:SESSION_SECRET="cambia-esto-por-un-secreto-aleatorio-largo"
$env:ADMIN_USERNAME="admin"
$env:ADMIN_PASSWORD_HASH="PEGA_AQUI_EL_HASH"
npm start
```

Abre http://localhost:3000. La base SQLite se crea automáticamente en `./data`.

## Estado actual
La primera base del proyecto contiene la estructura de datos, API pública, autenticación de administrador, endpoints administrativos genéricos, gestión de estado de reservas y formulario público de reservas. La interfaz de administración, edición de horarios/disponibilidad avanzada, carga segura de archivos, recuperación de contraseña y notificaciones por correo todavía requieren implementación. Las reservas actualmente bloquean el mismo profesional en la misma fecha y hora exacta; aún no calculan solapamientos según duración. No configurar el sitio públicamente hasta completar y probar esas capas.

## Seguridad y despliegue
No subas secretos ni hashes privados al repositorio. Usa HTTPS, variables de entorno y almacenamiento persistente para `DATA_DIR`. El almacenamiento de sesiones usa SQLite. Configura un administrador con una contraseña única y fuerte.