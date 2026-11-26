WITH resumen AS (
    SELECT c.id AS curso_id,c.codigo AS codigo_curso,c.nombre AS curso,c.seccion,c.umbral_riesgo_pct AS limite_critico,
           u.id AS alumno_id,concat_ws(', ',u.apellidos,u.nombres) AS nombre,al.codigo_alumno AS codigo,
           count(s.id)::int AS sesiones,count(a.id) FILTER(WHERE a.estado='falta')::int AS faltas
      FROM curso c JOIN periodo_academico p ON p.id=c.periodo_id AND p.activo
      JOIN matricula m ON m.curso_id=c.id AND m.estado='activa'
      JOIN usuario u ON u.id=m.alumno_id JOIN alumno al ON al.usuario_id=u.id
      JOIN sesion_clase s ON s.curso_id=c.id AND s.estado='cerrada'
      LEFT JOIN asistencia a ON a.sesion_id=s.id AND a.alumno_id=u.id
     WHERE c.eliminado_en IS NULL AND (CAST(:p1 AS uuid) IS NULL OR c.docente_id=:p1)
       AND (CAST(:p2 AS uuid) IS NULL OR c.id=:p2)
     GROUP BY c.id,u.id,al.codigo_alumno
), porcentajes AS (
    SELECT resumen.*,round(100.0*faltas/sesiones,1) AS porcentaje_faltas FROM resumen WHERE sesiones>=:p3
)
SELECT porcentajes.*,CASE WHEN porcentaje_faltas>=limite_critico THEN 'critico' ELSE 'advertencia' END AS nivel
  FROM porcentajes WHERE porcentaje_faltas>=least(:p4,limite_critico)
 ORDER BY (porcentaje_faltas>=limite_critico) DESC,porcentaje_faltas DESC,nombre
