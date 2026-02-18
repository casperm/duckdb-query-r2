export const MANIFEST_FILE_SCHEMA = {
  "type": "record",
  "name": "manifest_file",
  "fields": [
    { "name": "status", "type": "int" },
    { "name": "snapshot_id", "type": ["null", "long"], "default": null },
    { "name": "sequence_number", "type": ["null", "long"], "default": null },
    { "name": "file_sequence_number", "type": ["null", "long"], "default": null },
    {
      "name": "data_file",
      "type": {
        "type": "record",
        "name": "r2",
        "fields": [
          { "name": "content", "type": "int" },
          { "name": "file_path", "type": "string" },
          { "name": "file_format", "type": "string" },
          {
            "name": "partition",
            "type": {
              "type": "record",
              "name": "r102",
              "fields": []
            }
          },
          { "name": "record_count", "type": "long" },
          { "name": "file_size_in_bytes", "type": "long" },
          {
            "name": "column_sizes",
            "type": ["null", { "type": "array", "items": { "type": "record", "name": "k117_v118", "fields": [{ "name": "key", "type": "int" }, { "name": "value", "type": "long" }] } }],
            "default": null
          },
          {
            "name": "value_counts",
            "type": ["null", { "type": "array", "items": { "type": "record", "name": "k119_v120", "fields": [{ "name": "key", "type": "int" }, { "name": "value", "type": "long" }] } }],
            "default": null
          },
          {
            "name": "null_value_counts",
            "type": ["null", { "type": "array", "items": { "type": "record", "name": "k121_v122", "fields": [{ "name": "key", "type": "int" }, { "name": "value", "type": "long" }] } }],
            "default": null
          },
          {
              "name": "nan_value_counts",
              "type": ["null", { "type": "array", "items": { "type": "record", "name": "k123_v124", "fields": [{ "name": "key", "type": "int" }, { "name": "value", "type": "long" }] } }],
              "default": null
          },
          {
            "name": "lower_bounds",
             "type": ["null", { "type": "array", "items": { "type": "record", "name": "k125_v126", "fields": [{ "name": "key", "type": "int" }, { "name": "value", "type": "bytes" }] } }],
            "default": null
          },
          {
            "name": "upper_bounds",
            "type": ["null", { "type": "array", "items": { "type": "record", "name": "k127_v128", "fields": [{ "name": "key", "type": "int" }, { "name": "value", "type": "bytes" }] } }],
            "default": null
          },
          { "name": "key_metadata", "type": ["null", "bytes"], "default": null },
          { "name": "split_offsets", "type": ["null", { "type": "array", "items": "long" }], "default": null },
          { "name": "equality_ids", "type": ["null", { "type": "array", "items": "int" }], "default": null },
          { "name": "sort_order_id", "type": ["null", "int"], "default": null }
        ]
      }
    }
  ]
};

export const MANIFEST_LIST_SCHEMA = {
  "type": "record",
  "name": "manifest_list",
  "fields": [
    { "name": "manifest_path", "type": "string" },
    { "name": "manifest_length", "type": "long" },
    { "name": "partition_spec_id", "type": "int" },
    {
      "name": "content",
      "type": ["null", "int"],
      "default": null 
    },
    {
      "name": "sequence_number",
      "type": ["null", "long"],
      "default": null
    },
    {
      "name": "min_sequence_number",
      "type": ["null", "long"],
      "default": null
    },
    { "name": "added_snapshot_id", "type": ["null", "long"], "default": null },
    { "name": "added_files_count", "type": ["null", "int"], "default": null },
    { "name": "existing_files_count", "type": ["null", "int"], "default": null },
    { "name": "deleted_files_count", "type": ["null", "int"], "default": null },
    { "name": "added_rows_count", "type": ["null", "long"], "default": null },
    { "name": "existing_rows_count", "type": ["null", "long"], "default": null },
    { "name": "deleted_rows_count", "type": ["null", "long"], "default": null },
    {
      "name": "partitions",
      "type": ["null", {
        "type": "array",
        "items": {
          "type": "record",
          "name": "r508",
          "fields": [
            { "name": "contains_null", "type": "boolean" },
            { "name": "contains_nan", "type": ["null", "boolean"], "default": null },
            { "name": "lower_bound", "type": ["null", "bytes"], "default": null },
            { "name": "upper_bound", "type": ["null", "bytes"], "default": null }
          ]
        }
      }],
      "default": null
    }
  ]
};
