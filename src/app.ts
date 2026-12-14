import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { crearLimiteGeneral } from './middleware/rateLimit';
import { apiRouter } from './routes/apiRoutes';
import { authRouter } from './routes/authRoutes';
import { rtcRouter } from './routes/rtcRoutes';
import { salaRouter } from './routes/salaRoutes';
import { userRouter } from './routes/userRoutes';
import { swaggerDocument } from './swagger';

export function createApp(opciones?: { limiteGeneral?: { ventanaMs?: number; maxPeticiones?: number } }) {
  const app = express();
  // No anunciar la tecnología del servidor (S6-C07)
  app.disable('x-powered-by');
  // Render reenvía el tráfico detrás de un único proxy inverso
  app.set('trust proxy', 1);

  // Sin «/» final: el navegador envía el origen sin ella y CORS no coincidiría
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  app.use(
    cors({
      origin: frontendUrl,
    })
  );

  // Cabeceras básicas de seguridad (S6-C07)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // Cuerpos de máximo 20 KB: ningún endpoint necesita más y evita abusos
  app.use(express.json({ limit: '20kb' }));

  // Límite general de peticiones por IP en toda la API (S6-C07)
  app.use('/api', crearLimiteGeneral(opciones?.limiteGeneral).middleware);

  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
  app.use('/api/auth', authRouter);
  app.use('/api/usuarios', userRouter);
  app.use('/api/salas', salaRouter);
  app.use('/api/rtc', rtcRouter);
  app.use('/api', apiRouter);

  // Ruta que no existe → 404 en JSON, sin detalles internos
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Ruta no encontrada.' });
  });

  // JSON mal formado en el cuerpo de la petición → 400 con mensaje claro
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.type === 'entity.too.large') {
      res.status(413).json({ error: 'La información enviada es demasiado grande.' });
      return;
    }
    if (err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'El cuerpo de la petición no es un JSON válido.' });
      return;
    }
    res.status(500).json({ error: 'Ocurrió un error inesperado. Intenta de nuevo.' });
  });

  return app;
}

export const app = createApp();
