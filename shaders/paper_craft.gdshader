shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

uniform vec4 base_color : source_color = vec4(0.95, 0.92, 0.86, 1.0);
uniform vec4 edge_paper_color : source_color = vec4(0.99, 0.97, 0.93, 1.0);
uniform sampler2D paper_albedo_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D paper_normal_tex : hint_normal, filter_linear_mipmap, repeat_enable;

uniform float grain_scale = 1.65;
uniform float grain_strength = 0.24;
uniform float normal_strength = 0.52;
uniform float roughness_val = 0.90;
uniform float metallic_val = 0.0;
uniform float paper_rim_strength = 0.24;

// Dynamic paintball hit-flash & enemy paint splatter accumulation!
uniform float hit_flash = 0.0;
uniform float paint_stain_amount = 0.0;
uniform vec4 paint_stain_color : source_color = vec4(0.18, 0.52, 0.96, 1.0);

varying vec3 v_world_pos;
varying vec3 v_world_nrm;

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	v_world_nrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	// Consistent world-space triplanar-ish UV selection so paper fibers never stretch
	vec3 an = abs(v_world_nrm);
	vec2 p_uv = UV * grain_scale;
	if (an.y >= an.x && an.y >= an.z) {
		p_uv = v_world_pos.xz * 0.42 * grain_scale;
	} else if (an.x >= an.y && an.x >= an.z) {
		p_uv = v_world_pos.zy * 0.42 * grain_scale;
	} else {
		p_uv = v_world_pos.xy * 0.42 * grain_scale;
	}

	vec3 grain_tex = texture(paper_albedo_tex, p_uv).rgb;
	vec3 col = base_color.rgb * mix(vec3(1.0), grain_tex * 1.06, grain_strength);

	// Subtle height-based paper fold shading (richer shadow creases so every origami facet pops!)
	float up_factor = clamp(v_world_nrm.y * 0.5 + 0.5, 0.0, 1.0);
	col *= mix(0.80, 1.02, up_factor);

	// Signature die-cut white cardstock rim sheen at grazing angles!
	float ndotv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float rim = pow(1.0 - ndotv, 3.2) * paper_rim_strength;
	col = mix(col, edge_paper_color.rgb, clamp(rim, 0.0, 0.30));

	// Localized glossy enemy paint speckles when a trooper takes paintball hits (preserves team identity!)
	float rough = roughness_val;
	if (paint_stain_amount > 0.01) {
		float s1 = sin(v_world_pos.x * 11.5 + v_world_pos.y * 13.2) * cos(v_world_pos.z * 12.1 - v_world_pos.y * 9.7);
		float s2 = sin(v_world_pos.x * 19.3 - v_world_pos.z * 17.8) * 0.35;
		float spots = clamp((s1 + s2) * 0.5 + 0.5, 0.0, 1.0);
		float thresh = 0.88 - paint_stain_amount * 0.28;
		float mask = smoothstep(thresh, thresh + 0.06, spots);
		col = mix(col, paint_stain_color.rgb, mask * 0.86);
		rough = mix(rough, 0.14, mask * 0.88);
	}

	// Tactile bright white flash on fresh impact
	col = mix(col, vec3(1.0, 0.98, 0.92), clamp(hit_flash, 0.0, 0.85));

	ALBEDO = col;
	ROUGHNESS = rough;
	METALLIC = metallic_val;
	SPECULAR = mix(0.32, 0.72, 1.0 - rough);
	NORMAL_MAP = texture(paper_normal_tex, p_uv).rgb;
	NORMAL_MAP_DEPTH = normal_strength;
	EMISSION = vec3(1.0, 0.96, 0.86) * hit_flash * 0.35;
}
