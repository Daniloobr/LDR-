import { fetchData } from '../garmin.js';
import { validate } from '../schema.js';
try {
  const data = await fetchData(7);
  validate(data);
  console.log('Schema v1.0.2 válido.');
  console.log(JSON.stringify({
    inicio: data.days[0].date, fim: data.today,
    noitesComSono: data.days.filter(d => d.sleep != null).length,
    sessoes: data.sessions.length, amostrasBodyBattery: data.battery.length
  }, null, 2));
} catch (error) {
  console.error(error.message.startsWith('Configure ') ? error.message : 'Falha na consulta ou validação. Confira a conexão e o schema.');
  process.exitCode = 1;
}
