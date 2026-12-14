import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app, createApp } from '../app';
import { MENSAJE_DEMASIADAS_PETICIONES } from '../middleware/rateLimit';

describe('Seguridad básica y estabilidad (S6-C07)', () => {
  it('responde con cabeceras de seguridad y sin X-Powered-By', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('una ruta que no existe responde 404 en JSON sin detalles internos', async () => {
    const res = await request(app).get('/api/no-existe');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Ruta no encontrada.' });
  });

  it('un cuerpo de más de 20 KB responde 413 con mensaje claro', async () => {
    const res = await request(app)
      .post('/api/auth/ingresar-usuario')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ username: 'a'.repeat(25_000), password: 'x' }));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'La información enviada es demasiado grande.' });
  });

  it('JSON mal formado responde 400 sin mostrar el error interno', async () => {
    const res = await request(app)
      .post('/api/auth/ingresar-usuario')
      .set('Content-Type', 'application/json')
      .send('{malo');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/SyntaxError|at /);
  });

  it('limita las peticiones por IP y responde 429 con Retry-After', async () => {
    const limitada = createApp({ limiteGeneral: { ventanaMs: 60_000, maxPeticiones: 3 } });
    for (let i = 0; i < 3; i++) {
      expect((await request(limitada).get('/api/health')).status).toBe(200);
    }
    const res = await request(limitada).get('/api/health');
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: MENSAJE_DEMASIADAS_PETICIONES });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('Swagger sigue disponible fuera del límite de la API', async () => {
    const limitada = createApp({ limiteGeneral: { maxPeticiones: 1 } });
    await request(limitada).get('/api/health');
    const res = await request(limitada).get('/docs/');
    expect(res.status).toBe(200);
  });
});

describe('CORS con FRONTEND_URL terminado en «/» (S6-C07)', () => {
  it('acepta el origen aunque la variable tenga «/» al final', async () => {
    const antes = process.env.FRONTEND_URL;
    process.env.FRONTEND_URL = 'https://ejemplo.vercel.app/';
    try {
      const res = await request(createApp()).get('/api/health').set('Origin', 'https://ejemplo.vercel.app');
      expect(res.headers['access-control-allow-origin']).toBe('https://ejemplo.vercel.app');
    } finally {
      process.env.FRONTEND_URL = antes;
    }
  });
});
