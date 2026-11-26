SELECT c.codigo,c.nombre,c.seccion,p.codigo AS periodo,
    concat_ws(' ',u.nombres,u.apellidos) AS docente,
    count(DISTINCT s.id)::int AS sesiones,
    count(a.id) FILTER (WHERE a.estado='presente')::int AS presentes,
    count(a.id) FILTER (WHERE a.estado='tardanza')::int AS tardanzas,
    count(a.id) FILTER (WHERE a.estado='falta')::int AS faltas,
    count(a.id) FILTER (WHERE a.estado='justificada')::int AS justificadas
    FROM curso c JOIN periodo_academico p ON p.id=c.periodo_id AND p.activo=TRUE
    JOIN usuario u ON u.id=c.docente_id
    LEFT JOIN sesion_clase s ON s.curso_id=c.id AND s.estado='cerrada'
      AND (:p2::date IS NULL OR s.fecha >= :p2) AND (:p3::date IS NULL OR s.fecha <= :p3)
    LEFT JOIN asistencia a ON a.sesion_id=s.id
    WHERE c.eliminado_en IS NULL AND (:p1::uuid IS NULL OR c.id=:p1)
    GROUP BY c.id,p.codigo,u.nombres,u.apellidos ORDER BY c.codigo,c.seccion LIMIT 501
