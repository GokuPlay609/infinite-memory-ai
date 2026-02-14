export type JSONSchemaType = 
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'object'
  | 'array'
  | 'null';

export interface JSONSchema {
  type: JSONSchemaType | JSONSchemaType[];
  title?: string;
  description?: string;
  default?: unknown;
  examples?: unknown[];
  
  // String constraints
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  enum?: string[];
  
  // Number constraints
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  multipleOf?: number;
  
  // Array constraints
  items?: JSONSchema;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  
  // Object constraints
  properties?: Record<string, JSONSchema>;
  required?: string[];
  additionalProperties?: boolean | JSONSchema;
  patternProperties?: Record<string, JSONSchema>;
  minProperties?: number;
  maxProperties?: number;
  
  // Composition
  allOf?: JSONSchema[];
  anyOf?: JSONSchema[];
  oneOf?: JSONSchema[];
  not?: JSONSchema;
  
  // References
  $ref?: string;
  definitions?: Record<string, JSONSchema>;
  
  // OpenAI/Groq extensions
  defaultValue?: unknown;
}

export function createStringSchema(
  description: string,
  options?: {
    minLength?: number;
    maxLength?: number;
    pattern?: string;
    format?: string;
    enum?: string[];
    defaultValue?: string;
  }
): JSONSchema {
  return {
    type: 'string',
    description,
    ...options
  };
}

export function createNumberSchema(
  description: string,
  options?: {
    minimum?: number;
    maximum?: number;
    defaultValue?: number;
  }
): JSONSchema {
  return {
    type: 'number',
    description,
    ...options
  };
}

export function createIntegerSchema(
  description: string,
  options?: {
    minimum?: number;
    maximum?: number;
    defaultValue?: number;
  }
): JSONSchema {
  return {
    type: 'integer',
    description,
    ...options
  };
}

export function createBooleanSchema(
  description: string,
  options?: { defaultValue?: boolean }
): JSONSchema {
  return {
    type: 'boolean',
    description,
    ...options
  };
}

export function createObjectSchema(
  description: string,
  properties: Record<string, JSONSchema>,
  required?: string[]
): JSONSchema {
  return {
    type: 'object',
    description,
    properties,
    required: required || Object.keys(properties).filter(k => 
      !properties[k].default !== undefined
    ),
  };
}

export function createArraySchema(
  description: string,
  items: JSONSchema,
  options?: {
    minItems?: number;
    maxItems?: number;
  }
): JSONSchema {
  return {
    type: 'array',
    description,
    items,
    ...options
  };
}

export function createEnumSchema(
  description: string,
  values: string[],
  options?: { default?: string }
): JSONSchema {
  return {
    type: 'string',
    description,
    enum: values,
    ...options
  };
}
