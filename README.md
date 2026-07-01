# Biblioteca Digital | Grupo 1

Frontend para el proyecto final de IaC y microservicios. Este repo contiene solo la interfaz web del caso de uso **Biblioteca Digital** para el Grupo 1.

## Qué hace

- CRUD básico sobre libros del catálogo, incluyendo título, autor, ISBN y ejemplares disponibles.
- Acción para solicitar préstamo de un libro.
- Modo local para trabajar sin backend.
- Modo API para conectarse al servicio `catalog` detrás del ALB en AWS.
- Preparado para desplegarse como contenido estático en S3 y servirse por CloudFront.

## Requisitos

- Node.js 20 o superior.

## Desarrollo local

```bash
npm install
npm run dev
```

## Variables de entorno

Crea un archivo `.env.local` a partir de `.env.example` para apuntar al backend.

```bash
VITE_API_BASE_URL=https://api.tudominio.com
```

## Configuración contra AWS

Define la URL pública del ALB antes de compilar o ejecútala desde la UI:

```bash
set VITE_API_BASE_URL=https://tu-alb-publico
npm run build
```

En Linux o macOS:

```bash
export VITE_API_BASE_URL=https://tu-alb-publico
npm run build
```

Endpoints esperados:

- `GET /books`
- `POST /books`
- `PUT /books/:id`
- `DELETE /books/:id`
- `POST /loans`

## Notas de CORS

El backend debe permitir el origen del frontend desplegado en CloudFront. Si usan CloudFront, el origen será el dominio de distribución, por ejemplo `https://app.tudominio.com`.

## Despliegue sugerido

1. Ejecutar `npm run build` para generar `dist/`.
2. Subir el contenido de `dist/` a un bucket S3 privado.
3. Crear una distribución CloudFront apuntando al bucket S3 como origin.
4. Asociar un dominio como `app.tudominio.com` con CloudFront mediante Route 53.
5. Exponer el backend en otro subdominio, por ejemplo `api.tudominio.com`, detrás del ALB.

## Estructura

- `src/App.tsx`: pantalla principal y lógica del catálogo con CRUD de libros.
- `src/styles.css`: estilos de la interfaz.
- `index.html`: carga de fuentes y shell de la app.
