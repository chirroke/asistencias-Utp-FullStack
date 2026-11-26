SELECT id,fecha,to_char(hora_inicio AT TIME ZONE 'America/Lima','HH24:MI') AS hora
FROM sesion_clase WHERE curso_id=:p1 AND estado='cerrada'
AND (CAST(:p2 AS date) IS NULL OR fecha>=:p2) AND (CAST(:p3 AS date) IS NULL OR fecha<=:p3)
ORDER BY fecha,hora_inicio,id LIMIT 121
