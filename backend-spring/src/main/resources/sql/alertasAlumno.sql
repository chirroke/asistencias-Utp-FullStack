SELECT ar.id, ar.nivel::text AS nivel, ar.porcentaje_asistencia::float AS porcentaje_asistencia,
              ar.umbral_aplicado::float AS umbral_aplicado, ar.leida, ar.generada_en,
              c.codigo, c.nombre AS curso, c.seccion
       FROM alerta_riesgo ar JOIN curso c ON c.id = ar.curso_id
       WHERE ar.alumno_id = :p1 AND c.eliminado_en IS NULL
       ORDER BY ar.leida, ar.generada_en DESC LIMIT 20
