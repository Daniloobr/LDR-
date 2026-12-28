# Dados da cópia privada

Na pasta privada de trabalho, crie `dados.json` em UTF-8 com um objeto de até 16 MiB. Projete apenas os campos listados. Não copie respostas brutas. Use textos curtos de até 512 caracteres, sem links, chaves, endereços, nomes pessoais ou dados de localização. Remova informações identificáveis de títulos, nomes de exercícios e descrições. Campos opcionais sem medição devem ser omitidos. Preserve zeros medidos.

## Campos obrigatórios

- `at` é o instante ISO 8601 da consulta com fuso. `zone` é o fuso IANA da conta. `today` é a última data local do período. Datas usam AAAA-MM-DD.
- `days` é uma lista cronológica sem duplicatas, até `today` inclusive. Para cada `date`, inclua quando disponíveis `sleep` em minutos, `hrv` Garmin RMSSD em ms, `rest` Garmin em bpm, `ready` e `strain` da Gavu. Use apenas a data em dias sem leituras. Não misture RMSSD com SDNN. O gráfico de sono compara 7 ou 28 dias.
- `sessions` é uma lista de sessões reconciliadas. Inclua `id` inteiro local positivo único, `date`, `sport` (running, cycling, swimming ou strength), `title` e `done` booleano. Opcionais são `desc`, `plan`, `r`, `flag`, `work` e `moves`. Não use o ID da conta ou do treino original.
- `source` é uma lista com `provider` (garmin ou apple_health), `status` (connected ou disconnected) e, se conhecido, `lastSyncAt` em ISO 8601.
- `battery` é a série Garmin em ordem temporal, com `measurement` e `observedAt` em ISO 8601.
- `muscles` é um objeto por grupo (quads, hamstrings, calves, glutes, core, chest, back, shoulders, arms). Cada grupo conhecido contém `state` (rested, recovering ou fatigued), `contributors` (lista de rótulos locais) e `recoversAt` (instante ISO ou null). Não infira recuperação muscular a partir do sono.
- `extraMcp` é um objeto com `records` e `sensors` obrigatórios. Aceita `threshold` (limiar de FC em bpm) e `goal` (health, performance, return ou event). Sem dados, use objetos vazios para mapas e listas vazias para séries.

## Sessões e zonas

Use `plan` para prescrição e `r` para execução. Campos numéricos opcionais são durationMinutes, distanceKm ou distanceMeters, averagePaceSecondsPer100, averageStrokeRate, swolf, poolLengthMeters, averageSpeedKmh, averagePowerWatts, normalizedPowerWatts, calories, expectedRpe e effortScale. Só `r` admite `source` (garmin, gavu, manual ou apple_health). Marque `flag` apenas para registro atípico confirmado com duração e distância em km.

Em `extraMcp.sensors` use como chave o id local da sessão. O valor é um objeto com `samples`, lista de pares [FC média em bpm, segundos medidos]. Sem série, omita a chave. As zonas são estimadas a partir dos intervalos. Preserve lacunas e informe a cobertura.

## Força

Quando só houver contagens, use `moves` com pares [nome, número de séries]. Para histórico completo use `work` com uma lista de objetos com `name`, `kg` (volume informado, opcional) e `sets` (pares de repetições e carga em kg, null para ausências). Cada nome precisa existir em `extraMcp.records`.

Cada registro é indexado pelo nome do exercício e contém `id` de catálogo no formato gavu-exercise-N, `group` e `entries`. Cada entrada inclui date, completedAt, volumeKg e workoutRpe (estes dois últimos admitem null), perSide booleano e sets. Gere eventId, sessionId e attemptId **locais**, no formato 00000000-0000-4000-8000- seguido de doze dígitos sequenciais, mantendo as relações. Nunca reutilize identificadores remotos.

Cada série contém setNumber, phase (working ou warmup), kind (standard, warmup, drop ou failure), side (both, left ou right), reps, durationSeconds e loadKg. Os três últimos admitem null. Se houver contexto, preserve `loadContext` com convention, implementCount (1, 2 ou null) e equipmentContextId null. Não combine cargas com convenções diferentes.

## Personalização por conversa

O campo opcional `preferences` aceita os campos legados `sleep` (booleano) e `palette` (duas cores #RRGGBB) para compatibilidade com painéis antigos. Eles não alteram a exibição. Omita esses campos em novos painéis.
