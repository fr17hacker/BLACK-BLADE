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
- `DATA_DIR`: directorio persistente para SQLite (opcional).\n- `BUSINESS_TIME_ZONE`: zona horaria de las reservas; por defecto `America/Port-au-Prince`.

Ejemplo PowerShell:
```powershell
$env:SESSION_SECRET="cambia-esto-por-un-secreto-aleatorio-largo"
$env:ADMIN_USERNAME="admin"
$env:ADMIN_PASSWORD_HASH="PEGA_AQUI_EL_HASH"
npm start
```

Abre http://localhost:3000 para el sitio público y http://localhost:3000/admin para el panel privado. La base SQLite se crea automáticamente en `./data`.

## Estado actual
La aplicación incluye API pública, autenticación de administrador, panel CRUD, configuración del negocio, controles de reservas y formulario público. Las reservas pendientes y confirmadas se validan para evitar solapamientos según la duración del servicio. Las reservas se eliminan automáticamente cuando pasan 30 minutos desde la hora programada; la limpieza se ejecuta al iniciar el servidor y luego cada 15 segundos. La zona horaria predeterminada es America/Port-au-Prince y puede cambiarse con BUSINESS_TIME_ZONE. Las reservas canceladas liberan su horario. La carga segura de archivos, recuperación de contraseña, notificaciones por correo, pruebas integrales y almacenamiento persistente de producción siguen pendientes. El panel de administración está disponible en `/admin` y requiere las variables de entorno del administrador. El contenido inicial incluye nombres, precios, profesionales y reseñas ficticios: reemplázalos desde el panel antes de abrir el sitio al público. No usar Render Free con `DATA_DIR` en `/tmp` para reservas reales, porque los datos pueden perderse al reiniciar o recrear la instancia.

## Seguridad y despliegue
No subas secretos ni hashes privados al repositorio. Usa HTTPS, variables de entorno y almacenamiento persistente para `DATA_DIR`. El almacenamiento de sesiones usa SQLite. Configura un administrador con una contraseña única y fuerte.